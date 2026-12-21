import { type WindDown, WindDownReason, WindDownStatus } from '@app/types/wind-down';

describe('WindDownReason', () => {
  it('maps each reason to the string the backend reports', () => {
    expect(WindDownReason).toEqual({ LevelZero: 'LEVEL_ZERO', Region: 'REGION' });
  });
});

describe('WindDownStatus', () => {
  it('maps each phase to the status string the backend reports', () => {
    expect(WindDownStatus).toEqual({
      PreCutoff: 'PRE_CUTOFF',
      ReceiveDisabled: 'RECEIVE_DISABLED',
      GatedClosed: 'GATED_CLOSED',
    });
  });

  it('has exactly three distinct phases', () => {
    const values = Object.values(WindDownStatus);
    expect(values).toHaveLength(3);
    expect(new Set(values).size).toBe(3);
  });

  it('types a backend wind-down state with a status from the enum', () => {
    const state: WindDown = {
      status: WindDownStatus.ReceiveDisabled,
      reason: WindDownReason.Region,
      receiveDisabledAt: 1_785_542_400,
      finalDeadline: 1_788_134_400,
      gateArmsAt: 1_788_220_800,
      timezone: 'Europe/Paris',
    };
    expect(state.status).toBe('RECEIVE_DISABLED');
  });
});
