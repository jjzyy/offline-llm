import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addSpeechEndListener,
  addSpeechErrorListener,
  addSpeechResultListener,
  isAvailable,
  requestPermissions,
  start as startNative,
  stop as stopNative,
  SpeechErrorCode,
  type SpeechError,
} from '@dbkable/react-native-speech-to-text';

// iOS-only device locale would be the more correct default, but this app
// has no other localization yet — matches every other user-facing string.
const RECOGNITION_LANGUAGE = 'en-US';

export type SpeechToTextStatus = 'idle' | 'listening' | 'error';

// Wraps @dbkable/react-native-speech-to-text (patched — see
// patches/@dbkable+react-native-speech-to-text+1.2.2.patch — to force
// requiresOnDeviceRecognition, since the library doesn't set that by
// default and this app promises audio never leaves the device) into a
// small hook: permission handling, status, and a single onResult callback
// fed live partial transcripts as they arrive.
export function useSpeechToText() {
  const [status, setStatus] = useState<SpeechToTextStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const onResultRef = useRef<((transcript: string, isFinal: boolean) => void) | null>(null);

  useEffect(() => {
    const resultSub = addSpeechResultListener(result => {
      onResultRef.current?.(result.transcript, result.isFinal);
    });
    const errorSub = addSpeechErrorListener(error => {
      setStatus('error');
      setErrorMessage(describeSpeechError(error));
    });
    const endSub = addSpeechEndListener(() => {
      setStatus(prev => (prev === 'listening' ? 'idle' : prev));
    });
    return () => {
      resultSub.remove();
      errorSub.remove();
      endSub.remove();
    };
  }, []);

  const startListening = useCallback(
    async (onResult: (transcript: string, isFinal: boolean) => void) => {
      setErrorMessage(null);
      onResultRef.current = onResult;

      const available = await isAvailable();
      if (!available) {
        setStatus('error');
        setErrorMessage('Speech recognition is not available on this device.');
        return;
      }

      const granted = await requestPermissions();
      if (!granted) {
        setStatus('error');
        setErrorMessage(
          'Microphone and speech recognition access are needed to use dictation. You can enable them in Settings.',
        );
        return;
      }

      try {
        await startNative({ language: RECOGNITION_LANGUAGE });
        setStatus('listening');
      } catch (error) {
        setStatus('error');
        setErrorMessage(describeSpeechError(error));
      }
    },
    [],
  );

  const stopListening = useCallback(async () => {
    onResultRef.current = null;
    try {
      await stopNative();
    } finally {
      setStatus('idle');
    }
  }, []);

  return { status, errorMessage, startListening, stopListening };
}

function describeSpeechError(error: unknown): string {
  const code = (error as Partial<SpeechError> | null)?.code;
  switch (code) {
    case SpeechErrorCode.PERMISSION_DENIED:
      return 'Microphone or speech recognition access was denied. You can enable them in Settings.';
    case 'ON_DEVICE_NOT_SUPPORTED':
      return "On-device speech recognition isn't available for this language on this device.";
    case SpeechErrorCode.NOT_AVAILABLE:
      return 'Speech recognition is not available right now.';
    case SpeechErrorCode.RECOGNIZER_BUSY:
      return 'Speech recognition is already in use.';
    case SpeechErrorCode.AUDIO_ERROR:
      return 'Could not access the microphone.';
    default:
      return (error as Partial<SpeechError> | null)?.message || 'Speech recognition failed.';
  }
}
