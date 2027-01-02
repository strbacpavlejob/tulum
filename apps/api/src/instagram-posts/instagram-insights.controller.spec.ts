import { describe, expect, it, jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';
import { InstagramInsightsController } from './instagram-insights.controller';
import {
  InsightsRun,
  InsightsTableMissingError,
  InstagramInsightsService,
  StoredInsights,
} from './instagram-insights.service';

function setup(
  list: () => Promise<StoredInsights[]> = () => Promise.resolve([]),
) {
  const insights = {
    list: jest.fn(list),
    captureDue: jest.fn(() =>
      Promise.resolve({ checked: 0, stored: [], left: 0 } as InsightsRun),
    ),
  };
  const controller = new InstagramInsightsController(
    insights as unknown as InstagramInsightsService,
  );
  return { controller, insights };
}

describe('InstagramInsightsController', () => {
  it('lists at most 200 captures and at least one', async () => {
    const { controller, insights } = setup();

    await controller.list(500);
    await controller.list(0);
    await controller.list(30);

    expect(insights.list.mock.calls).toEqual([[200], [1], [30]]);
  });

  it('answers 503 before the table’s migration', async () => {
    const { controller } = setup(() =>
      Promise.reject(new InsightsTableMissingError()),
    );

    await expect(controller.list(50)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('runs the daily read now', async () => {
    const { controller, insights } = setup();

    await expect(controller.run()).resolves.toEqual({
      checked: 0,
      stored: [],
      left: 0,
    });
    expect(insights.captureDue).toHaveBeenCalledTimes(1);
  });
});
