import { useRef, useState, useEffect, useCallback } from 'react';
import Header from './components/Header';
import CameraSection from './components/CameraSection';
import InfoPanel from './components/InfoPanel';
import { useAppState } from './hooks/useAppState';
import { CameraService } from './services/CameraService';
import { DetectionService } from './services/DetectionService';
import { RootFactsService } from './services/RootFactsService';
import { APP_CONFIG } from './utils/config';
import { createDelay } from './utils/common';

function App() {
  const { state, actions } = useAppState();
  const detectionRef = useRef(null);
  const [currentTone, setCurrentTone] = useState('normal');
  const cameraServiceRef = useRef(null);
  const detectionServiceRef = useRef(null);
  const factsServiceRef = useRef(null);
  const lastDetectionTimeRef = useRef(0);
  const initializedRef = useRef(false);
  const detectingRef = useRef(false);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    const init = async () => {
      try {
        actions.setModelStatus('Memuat Model AI... (0%)');

        const camera = new CameraService();
        const detector = new DetectionService();
        const generator = new RootFactsService();

        cameraServiceRef.current = camera;
        detectionServiceRef.current = detector;
        factsServiceRef.current = generator;

        actions.setServices({ camera, detector, generator });

        actions.setModelStatus('Memuat Model AI... (25%)');

        await Promise.all([
          (async () => {
            await detector.loadModel();
          })(),
          (async () => {
            await generator.loadModel();
          })(),
        ]);

        actions.setModelStatus('Model AI Siap');
      } catch (err) {
        actions.setModelStatus('Gagal Memuat Model');
        actions.setError(err.message || 'Gagal menginisialisasi model AI');
      }
    };

    init();

    return () => {
      if (cameraServiceRef.current) {
        cameraServiceRef.current.stopCamera();
      }
    };
  }, []);

  const stopCameraAfterDetection = useCallback(() => {
    const camera = cameraServiceRef.current;
    if (camera?.isActive()) {
      camera.stopCamera();
    }
    actions.setRunning(false);
  }, []);

  const runDetection = useCallback(async () => {
    const camera = cameraServiceRef.current;
    const detector = detectionServiceRef.current;
    const generator = factsServiceRef.current;

    if (!camera || !detector || !generator) return;
    if (!camera.isActive() || !camera.isReady()) return;
    if (detectingRef.current) return;

    const now = Date.now();
    const fpsInterval = 1000 / (camera.fps || 30);
    if (now - lastDetectionTimeRef.current < fpsInterval) return;
    lastDetectionTimeRef.current = now;

    detectingRef.current = true;

    try {
      actions.setAppState('analyzing');

      const result = await detector.predict(camera.video);

      if (result && result.isValid) {
        const label = result.className;

        actions.setDetectionResult({ className: label, score: result.score });
        actions.setFunFactData(null);

        // Brief pause so the vegetable is clearly visible before the camera stops.
        await createDelay(APP_CONFIG.analyzingDelay);
        stopCameraAfterDetection();

        actions.setAppState('result');
        await createDelay(APP_CONFIG.factsGenerationDelay);

        const fact = await generator.generateFacts(label);

        if (fact) {
          actions.setFunFactData(fact);
        } else {
          actions.setFunFactData('error');
        }
      }
    } catch (err) {
      actions.setError(err.message);
    } finally {
      detectingRef.current = false;
    }
  }, [stopCameraAfterDetection]);

  useEffect(() => {
    if (state.isRunning && detectionServiceRef.current?.isLoaded()) {
      const interval = setInterval(runDetection, APP_CONFIG.detectionRetryInterval);
      detectionRef.current = () => clearInterval(interval);
      return () => {
        if (detectionRef.current) {
          detectionRef.current();
          detectionRef.current = null;
        }
      };
    }
  }, [state.isRunning, runDetection]);

  const handleToggleCamera = useCallback(async () => {
    const camera = cameraServiceRef.current;

    if (!camera) return;

    if (state.isRunning) {
      camera.stopCamera();
      detectingRef.current = false;
      actions.setRunning(false);
      actions.resetResults();
      return;
    }

    try {
      actions.resetResults();
      await camera.startCamera();
      actions.setRunning(true);
      actions.setError(null);
    } catch (err) {
      actions.setError(`Gagal memulai kamera: ${  err.message}`);
    }
  }, [state.isRunning]);

  const handleToneChange = useCallback((tone) => {
    setCurrentTone(tone);
    if (factsServiceRef.current) {
      factsServiceRef.current.setTone(tone);
    }
  }, []);

  const handleCopyFact = useCallback(async () => {
    const text = state.funFactData;
    if (!text || typeof text !== 'string') return;

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      actions.setError('Gagal menyalin ke clipboard');
    }
  }, [state.funFactData]);

  return (
    <div className="app-container">
      <Header modelStatus={state.modelStatus} />

      <main className="main-content">
        <CameraSection
          isRunning={state.isRunning}
          onToggleCamera={handleToggleCamera}
          onToneChange={handleToneChange}
          services={state.services}
          modelStatus={state.modelStatus}
          error={state.error}
          currentTone={currentTone}
        />

        <InfoPanel
          appState={state.appState}
          detectionResult={state.detectionResult}
          funFactData={state.funFactData}
          error={state.error}
          onCopyFact={handleCopyFact}
        />
      </main>

      <footer className="footer">
        <p>Powered by TensorFlow.js & Transformers.js</p>
      </footer>

      {state.error && (
        <div style={{
          position: 'fixed',
          bottom: '1rem',
          left: '50%',
          transform: 'translateX(-50%)',
          maxWidth: '380px',
          padding: '0.875rem 1rem',
          background: '#fef2f2',
          border: '1px solid #fecaca',
          borderRadius: 'var(--radius-md)',
          color: '#991b1b',
          fontSize: '0.8125rem',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          zIndex: 1000
        }}>
          <strong>Error:</strong> {state.error}
          <button
            onClick={() => actions.setError(null)}
            style={{
              marginLeft: 'auto',
              background: 'transparent',
              border: 'none',
              fontSize: '1.25rem',
              cursor: 'pointer',
              color: '#991b1b',
              padding: 0,
              lineHeight: 1
            }}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
