import React, { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { UploadCloud, Maximize, Minimize, Scan } from 'lucide-react';

const HologramCanvas = ({ onAnalyzeModel }) => {
  const mountRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [isExploded, setIsExploded] = useState(false);
  const [shaderMode, setShaderMode] = useState('hologram'); // ⚡ DEFAULT TO HOLOGRAM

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
  }, [isExploded]); // Dependency array needs isExploded so the toggle knows the current state

  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const modelGroupRef = useRef(null);
  const meshDataRef = useRef([]); 

  useEffect(() => {
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const gridHelper = new THREE.GridHelper(40, 80, 0x06b6d4, 0x06b6d4);
    gridHelper.material.opacity = 0.15;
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

    // ⚡ ENHANCED STUDIO LIGHTING FOR METALLIC REFLECTIONS
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1.5);
    hemiLight.position.set(0, 20, 0);
    scene.add(hemiLight);
    
    const dirLight = new THREE.DirectionalLight(0xffffff, 2.5); 
    dirLight.position.set(5, 10, 7);
    scene.add(dirLight);

    const backLight = new THREE.DirectionalLight(0x06b6d4, 3);
    backLight.position.set(-5, -5, -5);
    scene.add(backLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 + 0.1;

    const animate = () => {
      requestAnimationFrame(animate);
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
      window.removeEventListener('resize', handleResize);
      if (mountRef.current && renderer.domElement) {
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
          color: 0x050505,
          emissive: 0x06b6d4,
          emissiveIntensity: 0.6,
          transparent: true,
          opacity: 0.9,
          wireframe: false
        });
      } else if (shaderMode === 'wireframe') {
        data.mesh.material = new THREE.MeshBasicMaterial({
          color: 0x06b6d4,
          wireframe: true,
          transparent: true,
          opacity: 0.3
        });
      }
      // Force engine to recognize material swap
      data.mesh.material.needsUpdate = true;
    });
  }, [shaderMode, modelLoaded]);

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);

    const file = e.dataTransfer.files[0];
    if (!file) return;

    // ⚡ 1. 3D MODEL LOADER (.glb / .gltf)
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
          
          setShaderMode('hologram');
          setModelLoaded(true);
          setIsExploded(false);
        });
      };
      reader.readAsArrayBuffer(file);
    }

    // ⚡ 2. 2D HOLOGRAPHIC BLUEPRINT PROJECTION (.png / .jpg / .jpeg / .webp)
    else if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const texture = new THREE.TextureLoader().load(event.target.result, (tex) => {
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
        <div className="absolute inset-0 bg-cyan-950/40 border-2 border-cyan-400 border-dashed flex flex-col items-center justify-center z-50 pointer-events-none">
          <UploadCloud size={48} className="text-cyan-400 animate-bounce mb-2" />
          <span className="text-cyan-400 font-bold tracking-widest uppercase">Drop 3D Model or Photo Schematic to Project</span>
        </div>
      )}

      {modelLoaded && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center space-x-4 bg-black/80 border border-cyan-900/50 p-2 rounded-lg backdrop-blur-sm z-40">
          
          <div className="flex items-center space-x-1 bg-black/50 p-1 rounded border border-cyan-900/30">
            <button 
              onClick={() => setShaderMode('realistic')} 
              className={`px-3 py-1.5 rounded text-[10px] uppercase tracking-widest font-bold transition-colors ${shaderMode === 'realistic' ? 'bg-cyan-500 text-black' : 'text-cyan-600 hover:text-cyan-300'}`}
            >
              Realistic
            </button>
            <button 
              onClick={() => setShaderMode('hologram')} 
              className={`px-3 py-1.5 rounded text-[10px] uppercase tracking-widest font-bold transition-colors ${shaderMode === 'hologram' ? 'bg-cyan-500 text-black' : 'text-cyan-600 hover:text-cyan-300'}`}
            >
              Hologram
            </button>
            <button 
              onClick={() => setShaderMode('wireframe')} 
              className={`px-3 py-1.5 rounded text-[10px] uppercase tracking-widest font-bold transition-colors ${shaderMode === 'wireframe' ? 'bg-cyan-500 text-black' : 'text-cyan-600 hover:text-cyan-300'}`}
            >
              Wireframe
            </button>
          </div>

          <div className="w-px h-6 bg-cyan-900/50"></div>

          <button 
            onClick={toggleExplosion}
            className="flex items-center space-x-2 text-xs text-cyan-400 hover:text-cyan-200 hover:bg-cyan-900/30 px-3 py-1.5 rounded transition-all"
          >
            {isExploded ? <Minimize size={14} /> : <Maximize size={14} />}
            <span className="tracking-widest uppercase">{isExploded ? "Assemble" : "Explode"}</span>
          </button>

          <div className="w-px h-6 bg-cyan-900/50"></div>

          <button 
            onClick={captureAndAnalyze}
            className="flex items-center space-x-2 text-xs text-black bg-cyan-500 hover:bg-cyan-400 px-3 py-1.5 rounded font-bold transition-all shadow-[0_0_15px_rgba(6,182,212,0.5)]"
          >
            <Scan size={14} />
            <span className="tracking-widest uppercase">Analyze Model</span>
          </button>
          
        </div>
      )}
    </div>
  );
};

export default HologramCanvas;