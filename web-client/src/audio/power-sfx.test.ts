import { describe, test, expect, vi, afterEach } from 'vitest';
import { playPowerSfx } from './power-sfx';

class FakeParam {
  setValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
}
class FakeNode {
  connect = vi.fn();
}
class FakeOscillator extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  start = vi.fn();
  stop = vi.fn();
}
class FakeGain extends FakeNode {
  gain = new FakeParam();
}
class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  currentTime = 1;
  state = 'running';
  destination = {};
  oscillators: FakeOscillator[] = [];
  resume = vi.fn(async () => {});
  constructor() {
    FakeAudioContext.instances.push(this);
  }
  createOscillator() {
    const osc = new FakeOscillator();
    this.oscillators.push(osc);
    return osc;
  }
  createGain() {
    return new FakeGain();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeAudioContext.instances = [];
});

describe('playPowerSfx', () => {
  test('ignores events other than WINDSONG without creating an audio context', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    playPowerSfx('DORA_SEND');
    expect(FakeAudioContext.instances.length).toBe(0);
  });

  test('plays a three-note wind chime for WINDSONG and reuses the context', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    playPowerSfx('WINDSONG');
    playPowerSfx('windsong');
    expect(FakeAudioContext.instances.length).toBe(1);
    expect(FakeAudioContext.instances[0].oscillators.length).toBe(6);
    expect(FakeAudioContext.instances[0].oscillators[0].start).toHaveBeenCalled();
  });

  test('missing or throwing audio APIs are swallowed', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(() => playPowerSfx('WINDSONG')).not.toThrow();
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('blocked');
        }
      }
    );
    expect(() => playPowerSfx('WINDSONG')).not.toThrow();
  });
});
