/**
 * The venue capacity routes over HTTP: the real ClerkAuthGuard (with a fake
 * Clerk), AdminGuard and ValidationPipe, with the services stubbed. Also the
 * feed's venue_id parameter, which the venue QR page sends.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import request from 'supertest';
import { App } from 'supertest/types';
import { ClerkAuthGuard } from '../common/guards/clerk-auth.guard';
import { EventsCrudController } from '../events/events-crud.controller';
import { EventsCrudService } from '../events/events-crud.service';
import { EventsFeedService } from '../events/events-feed.service';
import { UsersService } from '../users/users.service';
import { VenueCapacityFilterService } from './venue-capacity-filter.service';
import { VenueCapacityController } from './venue-capacity.controller';
import { VenueCapacityService } from './venue-capacity.service';

const ADMIN = 'user_admin';
const GUEST = 'user_guest';
const TOKEN_USERS: Record<string, string> = {
  'admin-token': ADMIN,
  'guest-token': GUEST,
};
const AS_ADMIN = { Authorization: 'Bearer admin-token' };
const AS_GUEST = { Authorization: 'Bearer guest-token' };
const VENUE_ID = '7d514c9d-2759-46b5-a8d6-9f9179dd821c';

const resolved = <T>(value: T) =>
  jest.fn<(...args: unknown[]) => Promise<T>>(() => Promise.resolve(value));

const filterService = {
  getFilter: resolved({}),
  setFilter: jest.fn<(filter: unknown, userId: string) => Promise<unknown>>(
    (filter) => Promise.resolve(filter),
  ),
};
const venueCapacityService = {
  summary: resolved({}),
  listVenues: resolved([]),
  overrideVenue: resolved({}),
  upcomingEvents: resolved([]),
};
const eventsFeedService = {
  getActiveEvents: resolved([]),
  getActiveEventById: resolved({}),
};

const validFilter = {
  enabled: true,
  minimumCapacity: 'L',
  includeUnknownCapacity: false,
};
const validOverride = {
  capacity_category: 'XL',
  capacity_confidence: 'HIGH',
  capacity_estimate_min: 600,
  capacity_estimate_max: 900,
  capacity_verified: 800,
  capacity_notes: 'Official rental page: 800 standing.',
  capacity_sources: ['https://example.com/rent'],
};

describe('venue capacity routes', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const clerkGuard = new ClerkAuthGuard(new Reflector());
    Object.assign(clerkGuard, {
      clerkClient: {
        authenticateRequest: (webRequest: Request) => {
          const token = (webRequest.headers.get('authorization') ?? '').replace(
            'Bearer ',
            '',
          );
          const userId = TOKEN_USERS[token];
          return Promise.resolve({
            isAuthenticated: userId !== undefined,
            toAuth: () => ({ userId }),
          });
        },
      },
    });

    const moduleRef = await Test.createTestingModule({
      controllers: [VenueCapacityController, EventsCrudController],
      providers: [
        { provide: APP_GUARD, useValue: clerkGuard },
        {
          provide: UsersService,
          useValue: {
            isAdmin: (userId: string) => Promise.resolve(userId === ADMIN),
          },
        },
        { provide: VenueCapacityFilterService, useValue: filterService },
        { provide: VenueCapacityService, useValue: venueCapacityService },
        { provide: EventsFeedService, useValue: eventsFeedService },
        { provide: EventsCrudService, useValue: {} },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    // Same pipe as main.ts.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const http = () => request(app.getHttpServer());

  describe('PUT /venue-capacity/filter', () => {
    it('saves the filter for an admin, as that admin', async () => {
      await http()
        .put('/venue-capacity/filter')
        .set(AS_ADMIN)
        .send(validFilter)
        .expect(200);

      expect(filterService.setFilter).toHaveBeenCalledWith(validFilter, ADMIN);
    });

    it('is refused for anyone else', async () => {
      await http()
        .put('/venue-capacity/filter')
        .set(AS_GUEST)
        .send(validFilter)
        .expect(403);
      await http().put('/venue-capacity/filter').send(validFilter).expect(401);

      expect(filterService.setFilter).not.toHaveBeenCalled();
    });

    it.each([
      ['a minimum that is not a category', { minimumCapacity: 'UNKNOWN' }],
      ['a lowercase minimum', { minimumCapacity: 'l' }],
      ['enabled as text', { enabled: 'true' }],
      ['no unknown setting', { includeUnknownCapacity: undefined }],
    ])('refuses %s', async (_case, change) => {
      await http()
        .put('/venue-capacity/filter')
        .set(AS_ADMIN)
        .send({ ...validFilter, ...change })
        .expect(400);

      expect(filterService.setFilter).not.toHaveBeenCalled();
    });
  });

  describe('PATCH /venue-capacity/venues/:id', () => {
    it("saves an admin's override", async () => {
      await http()
        .patch(`/venue-capacity/venues/${VENUE_ID}`)
        .set(AS_ADMIN)
        .send(validOverride)
        .expect(200);

      expect(venueCapacityService.overrideVenue).toHaveBeenCalledWith(
        VENUE_ID,
        validOverride,
        ADMIN,
      );
    });

    it('takes nulls, to clear a value', async () => {
      await http()
        .patch(`/venue-capacity/venues/${VENUE_ID}`)
        .set(AS_ADMIN)
        .send({ ...validOverride, capacity_verified: null })
        .expect(200);
    });

    it('is refused for a host or a guest', async () => {
      await http()
        .patch(`/venue-capacity/venues/${VENUE_ID}`)
        .set(AS_GUEST)
        .send(validOverride)
        .expect(403);

      expect(venueCapacityService.overrideVenue).not.toHaveBeenCalled();
    });

    it.each([
      ['an unknown category', { capacity_category: 'HUGE' }],
      ['an unknown confidence', { capacity_confidence: 'CERTAIN' }],
      ['a size of 0', { capacity_estimate_min: 0 }],
      ['a fraction of a person', { capacity_verified: 300.5 }],
      ['a source that is not a link', { capacity_sources: ['the owner'] }],
      ['a status research would overwrite', { capacity_status: 'estimated' }],
    ])('refuses %s', async (_case, change) => {
      await http()
        .patch(`/venue-capacity/venues/${VENUE_ID}`)
        .set(AS_ADMIN)
        .send({ ...validOverride, ...change })
        .expect(400);

      expect(venueCapacityService.overrideVenue).not.toHaveBeenCalled();
    });

    it('refuses an id that is not a venue id', async () => {
      await http()
        .patch('/venue-capacity/venues/42')
        .set(AS_ADMIN)
        .send(validOverride)
        .expect(400);
    });
  });

  describe('GET /venue-capacity/upcoming-events', () => {
    it('gives an admin every venue’s events, 30 days unless asked', async () => {
      await http()
        .get('/venue-capacity/upcoming-events')
        .set(AS_ADMIN)
        .expect(200);
      await http()
        .get('/venue-capacity/upcoming-events?days=400')
        .set(AS_ADMIN)
        .expect(200);

      expect(venueCapacityService.upcomingEvents.mock.calls).toEqual([
        [30],
        [92],
      ]);
    });

    it('is refused for anyone else', async () => {
      await http()
        .get('/venue-capacity/upcoming-events')
        .set(AS_GUEST)
        .expect(403);
    });
  });

  describe('GET /events/active?venue_id', () => {
    it('passes a venue id to the feed', async () => {
      await http().get(`/events/active?venue_id=${VENUE_ID}`).expect(200);

      expect(eventsFeedService.getActiveEvents).toHaveBeenCalledWith(
        expect.objectContaining({ venue_id: VENUE_ID }),
        undefined,
      );
    });

    it('refuses a venue id that is not one', async () => {
      await http().get('/events/active?venue_id=ben-akiba').expect(400);

      expect(eventsFeedService.getActiveEvents).not.toHaveBeenCalled();
    });
  });
});
