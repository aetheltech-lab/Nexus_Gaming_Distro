import React, { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { UploadCloud, Maximize, Minimize, Scan } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const HologramCanvas = ({ onAnalyzeModel }) => {
  const mountRef = useRef(null);
  const { t } = useTranslation();
  const [isDragging, setIsDragging] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [isExploded, setIsExploded] = useState(false);
  const [shaderMode, setShaderMode] = useState('realistic'); // ⚡ Clean professional default

  // ⚡ NEXUS PROTOCOL: Listen for Jarvis's direct neural overrides to the 3D Engine
  useEffect(() => {
    const handleHologramControl = (e) => {
      const { explosion_state, shader_mode } = e.detail;
      
      if (explosion_state === 'EXPLODE' && !isExploded) {
        toggleExplosion();
      } else if (explosion_state === 'ASSEMBLE' && isExploded) {
        toggleExplosion();
      }

      if (shader_mode !== 'NO_CHANGE' && ['hologram', 'wireframe', 'realistic'].includes(shader_mode)) {
        setShaderMode(shader_mode);
      }
    };

    window.addEventListener('HOLOGRAM_CONTROL', handleHologramControl);
    return () => window.removeEventListener('HOLOGRAM_CONTROL', handleHologramControl);
  }, [isExploded]);

  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const modelGroupRef = useRef(null);
  const meshDataRef = useRef([]); 

  useEffect(() => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x09090b); // Match zinc-950
    sceneRef.current = scene;

    const gridHelper = new THREE.GridHelper(40, 80, 0x3f3f46, 0x27272a);
    gridHelper.material.opacity = 0.5;
    gridHelper.material.transparent = true;
    gridHelper.position.y = -2;
    scene.add(gridHelper);

    const width = mountRef.current?.clientWidth || window.innerWidth / 2;
    const height = mountRef.current?.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(0, 2, 8);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // ⚡ STUDIO LIGHTING
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1.5);
    hemiLight.position.set(0, 20, 0);
    scene.add(hemiLight);
    
    const dirLight = new THREE.DirectionalLight(0xffffff, 2.5); 
    dirLight.position.set(5, 10, 7);
    scene.add(dirLight);

    const backLight = new THREE.DirectionalLight(0x3b82f6, 2);
    backLight.position.set(-5, -5, -5);
    scene.add(backLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 + 0.1;

    let animId = null;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!mountRef.current) return;
      const newWidth = mountRef.current.clientWidth;
      const newHeight = mountRef.current.clientHeight;
      camera.aspect = newWidth / newHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(newWidth, newHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      if (animId) cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      renderer.dispose();
      if (mountRef.current && renderer.domElement && mountRef.current.contains(renderer.domElement)) {
        mountRef.current.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    if (!modelLoaded) return;
    
    meshDataRef.current.forEach((data) => {
      if (shaderMode === 'realistic') {
        data.mesh.material = data.originalMaterial;
      } else if (shaderMode === 'hologram') {
        data.mesh.material = new THREE.MeshStandardMaterial({
          color: 0x18181b,
          emissive: 0x3b82f6,
          emissiveIntensity: 0.4,
          transparent: true,
          opacity: 0.9,
          wireframe: false
        });
      } else if (shaderMode === 'wireframe') {
        data.mesh.material = new THREE.MeshBasicMaterial({
          color: 0x3b82f6,
          wireframe: true,
          transparent: true,
          opacity: 0.5
        });
      }
      data.mesh.material.needsUpdate = true;
    });
  }, [shaderMode, modelLoaded]);

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);

    const file = e.dataTransfer.files[0];
    if (!file) return;

    if (file.name.endsWith('.glb') || file.name.endsWith('.gltf')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const arrayBuffer = event.target.result;
        const loader = new GLTFLoader();
        
        loader.parse(arrayBuffer, '', (gltf) => {
          if (modelGroupRef.current) sceneRef.current.remove(modelGroupRef.current);
          meshDataRef.current = [];

          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z);
          const scale = 4 / maxDim;
          model.scale.setScalar(scale);
          model.position.sub(center.multiplyScalar(scale));

          model.traverse((child) => {
            if (child.isMesh) {
              const origMat = child.material; 
              const childBox = new THREE.Box3().setFromObject(child);
              const childCenter = childBox.getCenter(new THREE.Vector3());
              let direction = childCenter.clone().normalize();
              if (direction.lengthSq() === 0) direction.set(0, 1, 0);
              
              meshDataRef.current.push({
                mesh: child,
                originalPos: child.position.clone(),
                explodePos: child.position.clone().add(direction.multiplyScalar(6.0)),
                originalMaterial: origMat 
              });
            }
          });

          const group = new THREE.Group();
          group.add(model);
          sceneRef.current.add(group);
          modelGroupRef.current = group;
          
          setShaderMode('realistic');
          setModelLoaded(true);
          setIsExploded(false);
        });
      };
      reader.readAsArrayBuffer(file);
    } else if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        new THREE.TextureLoader().load(event.target.result, (tex) => {
          if (modelGroupRef.current) sceneRef.current.remove(modelGroupRef.current);
          meshDataRef.current = [];

          const aspect = tex.image.width / tex.image.height;
          const planeGeo = new THREE.PlaneGeometry(4 * aspect, 4);
          const planeMat = new THREE.MeshStandardMaterial({
            map: tex,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
            roughness: 0.2
          });

          const mesh = new THREE.Mesh(planeGeo, planeMat);
          mesh.position.set(0, 1, 0);

          const group = new THREE.Group();
          group.add(mesh);
          sceneRef.current.add(group);
          modelGroupRef.current = group;

          setModelLoaded(true);
          setIsExploded(false);
          setShaderMode('realistic');
        });
      };
      reader.readAsDataURL(file);
    }
  };

  const toggleExplosion = () => {
    const exploding = !isExploded;
    setIsExploded(exploding);
    meshDataRef.current.forEach(data => {
      data.mesh.position.copy(exploding ? data.explodePos : data.originalPos);
    });
  };

  const captureAndAnalyze = () => {
    const dataUrl = rendererRef.current.domElement.toDataURL('image/png');
    if (onAnalyzeModel) {
      onAnalyzeModel(dataUrl);
    }
  };

  return (
    <div 
      className="w-full h-full relative"
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      <div ref={mountRef} className="w-full h-full" />

      {isDragging && (
        <div className="absolute inset-0 bg-zinc-950/80 border-2 border-blue-500 border-dashed flex flex-col items-center justify-center z-50 pointer-events-none backdrop-blur-sm">
          <UploadCloud size={48} className="text-blue-500 animate-bounce mb-3" />
          <span className="text-zinc-100 font-semibold tracking-wide uppercase text-sm">{t('designer.drop', 'Drop 3D Model or Schematic to Project')}</span> {/* ⚡ TRANSLATED */}
        </div>
      )}

      {modelLoaded && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center space-x-3 bg-zinc-900 border border-zinc-800 p-2 rounded-lg shadow-xl z-40">
          
          <div className="flex items-center space-x-1 bg-zinc-950 p-1 rounded border border-zinc-800">
            <button 
              onClick={() => setShaderMode('realistic')} 
              className={`px-3 py-1.5 rounded text-[11px] uppercase font-semibold tracking-wider transition-colors ${shaderMode === 'realistic' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              {t('designer.realistic', 'Realistic')} {/* ⚡ TRANSLATED */}
            </button>
            <button 
              onClick={() => setShaderMode('hologram')} 
              className={`px-3 py-1.5 rounded text-[11px] uppercase font-semibold tracking-wider transition-colors ${shaderMode === 'hologram' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              {t('designer.hologram', 'Hologram')} {/* ⚡ TRANSLATED */}
            </button>
            <button 
              onClick={() => setShaderMode('wireframe')} 
              className={`px-3 py-1.5 rounded text-[11px] uppercase font-semibold tracking-wider transition-colors ${shaderMode === 'wireframe' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              {t('designer.wireframe', 'Wireframe')} {/* ⚡ TRANSLATED */}
            </button>
          </div>

          <div className="w-px h-6 bg-zinc-800"></div>

          <button 
            onClick={toggleExplosion}
            className="flex items-center space-x-2 text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 px-3 py-2 rounded-md transition-all font-semibold uppercase tracking-wider"
          >
            {isExploded ? <Minimize size={14} /> : <Maximize size={14} />}
            <span>{isExploded ? t('designer.assemble', 'Assemble') : t('designer.explode', 'Explode')}</span> {/* ⚡ TRANSLATED */}
          </button>

          <div className="w-px h-6 bg-zinc-800"></div>

          <button 
            onClick={captureAndAnalyze}
            className="flex items-center space-x-2 text-[11px] text-white bg-blue-600 hover:bg-blue-500 px-4 py-2 rounded-md font-bold tracking-wider uppercase transition-all shadow-sm"
          >
            <Scan size={14} />
            <span>{t('designer.analyze', 'Analyze Model')}</span> {/* ⚡ TRANSLATED */}
          </button>
          
        </div>
      )}
    </div>
  );
};

export default HologramCanvas;