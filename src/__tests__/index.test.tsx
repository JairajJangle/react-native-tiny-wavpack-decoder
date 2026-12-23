import { DeviceEventEmitter, NativeModules } from 'react-native';

const nativeModule = {
  decodeWavPack: jest.fn(),
  addListener: jest.fn(),
  removeListeners: jest.fn(),
};

// The library resolves its native module at import time, so the mock has to be
// registered before the library is required.
NativeModules.TinyWavPackDecoderModule = nativeModule;

const library =
  require('../index') as typeof import('react-native-tiny-wavpack-decoder');
const TinyWavPackDecoder = library.default;

const PROGRESS_EVENT = 'onProgressUpdate';

const flushPromises = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  TinyWavPackDecoder.removeAllListeners();
  jest.clearAllMocks();
  nativeModule.decodeWavPack.mockReset();
  nativeModule.decodeWavPack.mockResolvedValue('Success');
});

describe('module shape', () => {
  it('exposes the documented API as the only export', () => {
    expect(Object.keys(library)).toEqual(['default']);
    expect(Object.keys(TinyWavPackDecoder).sort()).toEqual([
      'addProgressListener',
      'decode',
      'removeAllListeners',
    ]);
  });
});

describe('decode', () => {
  it('passes the paths and the default options to the native module', async () => {
    await TinyWavPackDecoder.decode('/in.wv', '/out.wav');

    expect(nativeModule.decodeWavPack).toHaveBeenCalledTimes(1);
    expect(nativeModule.decodeWavPack).toHaveBeenCalledWith(
      '/in.wv',
      '/out.wav',
      -1,
      16
    );
  });

  it('keeps the default of each option that is left out', async () => {
    await TinyWavPackDecoder.decode('/in.wv', '/out.wav', { maxSamples: 1000 });
    await TinyWavPackDecoder.decode('/in.wv', '/out.wav', {
      bitsPerSample: 24,
    });
    await TinyWavPackDecoder.decode('/in.wv', '/out.wav', {
      maxSamples: undefined,
      bitsPerSample: undefined,
    });

    expect(nativeModule.decodeWavPack.mock.calls).toEqual([
      ['/in.wv', '/out.wav', 1000, 16],
      ['/in.wv', '/out.wav', -1, 24],
      ['/in.wv', '/out.wav', -1, 16],
    ]);
  });

  it('passes a maxSamples of 0 through instead of using the default', async () => {
    await TinyWavPackDecoder.decode('/in.wv', '/out.wav', { maxSamples: 0 });

    expect(nativeModule.decodeWavPack).toHaveBeenCalledWith(
      '/in.wv',
      '/out.wav',
      0,
      16
    );
  });

  it.each([8, 16, 24, 32] as const)(
    'accepts %i bits per sample',
    async (bitsPerSample) => {
      await TinyWavPackDecoder.decode('/in.wv', '/out.wav', { bitsPerSample });

      expect(nativeModule.decodeWavPack).toHaveBeenCalledWith(
        '/in.wv',
        '/out.wav',
        -1,
        bitsPerSample
      );
    }
  );

  it.each([0, 12, -16, 64, NaN, null, '16'])(
    'rejects %p bits per sample without calling the native module',
    async (bitsPerSample) => {
      await expect(
        TinyWavPackDecoder.decode('/in.wv', '/out.wav', {
          bitsPerSample: bitsPerSample as unknown as 16,
        })
      ).rejects.toThrow('bitsPerSample must be 8, 16, 24, or 32');

      expect(nativeModule.decodeWavPack).not.toHaveBeenCalled();
    }
  );

  it('resolves with the value of the native module', async () => {
    nativeModule.decodeWavPack.mockResolvedValue('decoded');

    await expect(TinyWavPackDecoder.decode('/in.wv', '/out.wav')).resolves.toBe(
      'decoded'
    );
  });

  it('stays pending until the native module settles', async () => {
    let finish: (value: string) => void = () => {};
    nativeModule.decodeWavPack.mockReturnValue(
      new Promise<string>((resolve) => {
        finish = resolve;
      })
    );
    const onResolve = jest.fn();
    const decoding = TinyWavPackDecoder.decode('/in.wv', '/out.wav').then(
      onResolve
    );

    await flushPromises();
    expect(onResolve).not.toHaveBeenCalled();

    finish('Success');
    await decoding;
    expect(onResolve).toHaveBeenCalledWith('Success');
  });

  it('rejects with the unchanged native error', async () => {
    const error = Object.assign(new Error('Failed to open file'), {
      code: 'DECODE_ERROR',
    });
    nativeModule.decodeWavPack.mockRejectedValue(error);

    await expect(TinyWavPackDecoder.decode('/in.wv', '/out.wav')).rejects.toBe(
      error
    );
  });

  it('turns a synchronous native throw into a rejection', async () => {
    const error = new Error('bridge error');
    nativeModule.decodeWavPack.mockImplementation(() => {
      throw error;
    });

    await expect(TinyWavPackDecoder.decode('/in.wv', '/out.wav')).rejects.toBe(
      error
    );
  });
});

describe('addProgressListener', () => {
  it('calls back with the progress number only', () => {
    const callback = jest.fn();
    TinyWavPackDecoder.addProgressListener(callback);

    DeviceEventEmitter.emit(PROGRESS_EVENT, { progress: 0 });
    DeviceEventEmitter.emit(PROGRESS_EVENT, { progress: 0.5 });
    DeviceEventEmitter.emit(PROGRESS_EVENT, { progress: 1 });

    expect(callback.mock.calls).toEqual([[0], [0.5], [1]]);
  });

  it.each([undefined, null, {}, { progress: '0.5' }, { progress: null }])(
    'ignores the malformed event %p',
    (event) => {
      const callback = jest.fn();
      TinyWavPackDecoder.addProgressListener(callback);

      DeviceEventEmitter.emit(PROGRESS_EVENT, event);

      expect(callback).not.toHaveBeenCalled();
    }
  );

  it('does not react to other events', () => {
    const callback = jest.fn();
    TinyWavPackDecoder.addProgressListener(callback);

    DeviceEventEmitter.emit('somethingElse', { progress: 0.5 });

    expect(callback).not.toHaveBeenCalled();
  });

  it('notifies every listener and stops after its own remove()', () => {
    const first = jest.fn();
    const second = jest.fn();
    const subscription = TinyWavPackDecoder.addProgressListener(first);
    TinyWavPackDecoder.addProgressListener(second);

    DeviceEventEmitter.emit(PROGRESS_EVENT, { progress: 0.1 });
    subscription.remove();
    DeviceEventEmitter.emit(PROGRESS_EVENT, { progress: 0.2 });

    expect(first.mock.calls).toEqual([[0.1]]);
    expect(second.mock.calls).toEqual([[0.1], [0.2]]);
  });

  it('tells the native module when it is observed and when it is not', () => {
    const subscription = TinyWavPackDecoder.addProgressListener(jest.fn());
    expect(nativeModule.addListener).toHaveBeenCalledWith(PROGRESS_EVENT);

    subscription.remove();
    subscription.remove();
    expect(nativeModule.removeListeners.mock.calls).toEqual([[1]]);
  });
});

describe('removeAllListeners', () => {
  it('stops every listener and reports their number to the native module', () => {
    const first = jest.fn();
    const second = jest.fn();
    TinyWavPackDecoder.addProgressListener(first);
    TinyWavPackDecoder.addProgressListener(second);

    TinyWavPackDecoder.removeAllListeners();
    DeviceEventEmitter.emit(PROGRESS_EVENT, { progress: 0.5 });

    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    expect(nativeModule.removeListeners.mock.calls).toEqual([[2]]);
  });

  it('can be called without listeners and allows new ones afterwards', () => {
    TinyWavPackDecoder.removeAllListeners();

    const callback = jest.fn();
    TinyWavPackDecoder.addProgressListener(callback);
    DeviceEventEmitter.emit(PROGRESS_EVENT, { progress: 0.5 });

    expect(callback).toHaveBeenCalledWith(0.5);
  });
});
