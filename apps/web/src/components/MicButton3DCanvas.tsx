'use client';

import { useEffect, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import type * as THREE from 'three';

interface MicMeshProps {
  isListening: boolean;
  pulseSignal: number;
}

function MicMesh({ isListening, pulseSignal }: MicMeshProps) {
  const groupRef = useRef<THREE.Group | null>(null);
  const boostRef = useRef(0);

  useEffect(() => {
    if (isListening && pulseSignal > 0) {
      boostRef.current = 0.22;
    }
  }, [isListening, pulseSignal]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;

    boostRef.current = Math.max(0, boostRef.current - delta * 1.4);
    const t = state.clock.elapsedTime;
    const idleWave = isListening
      ? Math.sin(t * 4.2) * 0.07
      : Math.sin(t * 1.8) * 0.03;
    const targetScale = 1 + idleWave + boostRef.current;

    group.scale.x += (targetScale - group.scale.x) * Math.min(1, delta * 12);
    group.scale.y += (targetScale - group.scale.y) * Math.min(1, delta * 12);
    group.scale.z += (targetScale - group.scale.z) * Math.min(1, delta * 12);

    if (isListening) {
      group.rotation.y += delta * 1.25;
      group.rotation.x = Math.sin(t * 2.4) * 0.22;
    } else {
      group.rotation.y = Math.sin(t * 1.1) * 0.35;
      group.rotation.x = Math.cos(t * 0.9) * 0.12;
    }
  });

  return (
    <group ref={groupRef}>
      {isListening ? (
        <mesh>
          <boxGeometry args={[1.38, 1.38, 1.38]} />
          <meshStandardMaterial
            color="#D94326"
            roughness={0.42}
            metalness={0.06}
          />
        </mesh>
      ) : (
        <>
          <mesh>
            <sphereGeometry args={[1.08, 32, 32]} />
            <meshStandardMaterial
              color="#D94326"
              roughness={0.45}
              metalness={0.05}
            />
          </mesh>
          {/* Minimalist 3D mic capsule */}
          <mesh position={[0, 0.14, 1.04]}>
            <capsuleGeometry args={[0.17, 0.26, 8, 16]} />
            <meshStandardMaterial color="#FFFFFF" roughness={0.35} />
          </mesh>
          {/* Minimalist mic stem */}
          <mesh position={[0, -0.32, 1.04]}>
            <cylinderGeometry args={[0.045, 0.045, 0.24, 12]} />
            <meshStandardMaterial color="#FFFFFF" roughness={0.35} />
          </mesh>
        </>
      )}
    </group>
  );
}

export default function MicButton3DCanvas({
  isListening,
  pulseSignal,
}: MicMeshProps) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 0, 3.2], fov: 42 }}
      gl={{ alpha: true, antialias: true }}
      style={{
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        display: 'block',
      }}
    >
      <ambientLight intensity={0.95} />
      <directionalLight position={[3, 4, 5]} intensity={1.15} />
      <directionalLight position={[-3, -2, 2]} intensity={0.35} />
      <MicMesh isListening={isListening} pulseSignal={pulseSignal} />
    </Canvas>
  );
}
