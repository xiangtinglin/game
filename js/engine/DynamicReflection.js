/**
 * 動態反射渲染器
 * 實現從任意位置生成 6 方向 CubeMap 用於真實反射
 */
class DynamicReflection {
    constructor(webglCore, shaderManager, frameBuffer) {
        this.webglCore = webglCore;
        this.gl = webglCore.getContext();
        this.shaderManager = shaderManager;
        this.frameBuffer = frameBuffer;
        
        // CubeMap 設定
        this.cubeMapSize = 256;
        this.cubeMapName = 'dynamicReflection';
        
        // 場景物件參考
        this.sceneObjects = null;
        
        // 6 個方向的攝影機設定
        this.cubeMapCameras = this.createCubeMapCameras();
        
        // 渲染統計
        this.renderCalls = 0;
        
        // 初始化動態 CubeMap FBO
        this.initDynamicCubeMap();
        
        console.log('Dynamic Reflection renderer initialized');
    }
    
    // 初始化動態 CubeMap
    initDynamicCubeMap() {
        if (!this.frameBuffer) return;
        
        const cubeMapFBO = this.frameBuffer.createDynamicCubeMapFBO(
            this.cubeMapName, 
            this.cubeMapSize
        );
        
        if (cubeMapFBO) {
            console.log(`Dynamic CubeMap ready: ${this.cubeMapSize}x${this.cubeMapSize}`);
        } else {
            console.error('Failed to create dynamic CubeMap FBO');
        }
    }
    
    // 創建 6 個方向的攝影機設定
    createCubeMapCameras() {
        const cameras = [];
        
        // 6 個方向：+X, -X, +Y, -Y, +Z, -Z
        const directions = [
            { target: [1, 0, 0], up: [0, -1, 0] },   // +X (右)
            { target: [-1, 0, 0], up: [0, -1, 0] },  // -X (左)
            { target: [0, 1, 0], up: [0, 0, 1] },    // +Y (上)
            { target: [0, -1, 0], up: [0, 0, -1] },  // -Y (下)
            { target: [0, 0, 1], up: [0, -1, 0] },   // +Z (前)
            { target: [0, 0, -1], up: [0, -1, 0] }   // -Z (後)
        ];
        
        directions.forEach((dir, index) => {
            const camera = new Camera();
            camera.setFieldOfView(90);
            camera.setAspectRatio(1.0);
            camera.setNearFar(0.1, 1000);
            
            cameras.push({
                camera: camera,
                target: dir.target,
                up: dir.up,
                faceIndex: index
            });
        });
        
        return cameras;
    }
    
    // 設定場景物件參考
    setSceneObjects(objects) {
        this.sceneObjects = objects;
        
        // 嘗試從場景物件中獲取紋理管理器
        if (objects && objects.scene && objects.scene.textureManager) {
            this.textureManager = objects.scene.textureManager;
        }
    }
    
    // 設定紋理管理器
    setTextureManager(textureManager) {
        this.textureManager = textureManager;
    }
    
    // 渲染動態 CubeMap
    renderCubeMap(position, excludeCamera = null) {
        if (!this.sceneObjects) {
            console.warn('Scene objects not set for dynamic reflection');
            return false;
        }
        
        console.log(`Rendering dynamic CubeMap from position: [${position.join(', ')}]`);
        
        // 逐一渲染 6 個面
        this.cubeMapCameras.forEach((cameraSetup, faceIndex) => {
            this.renderCubeMapFace(position, cameraSetup, faceIndex);
        });
        
        // 確保回到主 FBO
        if (this.frameBuffer) {
            this.frameBuffer.unbind();
        }
        
        this.renderCalls++;
        console.log(`Dynamic CubeMap rendered (call #${this.renderCalls})`);
        
        return true;
    }
    
    // 渲染 CubeMap 的單個面
    renderCubeMapFace(position, cameraSetup, faceIndex) {
        // 綁定 CubeMap FBO 的這個面
        if (!this.frameBuffer || !this.frameBuffer.bindCubeMapFace) {
            return;
        }
        
        if (!this.frameBuffer.bindCubeMapFace(this.cubeMapName, faceIndex)) {
            return;
        }
        
        // 設定攝影機位置和方向
        const camera = cameraSetup.camera;
        camera.setPosition(position[0], position[1], position[2]);
        
        // 計算目標位置
        const target = [
            position[0] + cameraSetup.target[0],
            position[1] + cameraSetup.target[1],
            position[2] + cameraSetup.target[2]
        ];
        
        camera.lookAt(position, target, cameraSetup.up);
        camera.update();
        
        // 渲染這個方向的場景
        this.renderSceneFromDirection(camera);
    }
    
    // 從特定方向渲染場景
    renderSceneFromDirection(camera) {
        const lightData = this.sceneObjects.lighting;
        
        // 1. 渲染天空盒
        if (this.sceneObjects.scene && this.sceneObjects.scene.renderSkybox) {
            this.sceneObjects.scene.renderSkybox(camera);
        }
        
        // 2. 渲染地面
        if (this.sceneObjects.scene && this.sceneObjects.scene.renderGround) {
            this.sceneObjects.scene.renderGround(camera, lightData);
        }
        
        // 3. 渲染坦克
        if (this.sceneObjects.tank && this.sceneObjects.tank.render) {
            this.sceneObjects.tank.render(camera, lightData, this.getTextureManager());
        }
        
        // 4. 渲染目標球
        if (this.sceneObjects.targets && this.sceneObjects.targets.render) {
            this.sceneObjects.targets.render(camera, lightData, this.getTextureManager());
        }
        
        // 5. 渲染砲彈
        if (this.sceneObjects.bullets && this.sceneObjects.bullets.render) {
            this.sceneObjects.bullets.render(camera, lightData, this.getTextureManager());
        }
        
        // 注意：不渲染鏡面球本身，避免無限遞迴
    }
    
    // 獲取紋理管理器
    getTextureManager() {
        // 優先使用已設定的紋理管理器
        if (this.textureManager) {
            return this.textureManager;
        }
        
        // 嘗試從場景物件中獲取
        if (this.sceneObjects && this.sceneObjects.scene) {
            if (this.sceneObjects.scene.textureManager) {
                this.textureManager = this.sceneObjects.scene.textureManager;
                return this.textureManager;
            }
        }
        
        console.warn('TextureManager not available for dynamic reflection');
        return null;
    }
    
    // 獲取動態生成的 CubeMap 紋理
    getDynamicCubeMap() {
        if (!this.frameBuffer || !this.frameBuffer.getDynamicCubeMapTexture) {
            return null;
        }
        
        return this.frameBuffer.getDynamicCubeMapTexture(this.cubeMapName);
    }
    
    // 綁定動態 CubeMap 到著色器
    bindDynamicCubeMap(textureUnit = 0) {
        return this.frameBuffer.bindDynamicCubeMap(this.cubeMapName, textureUnit);
    }
    
    // 設定 CubeMap 解析度
    setCubeMapSize(size) {
        if (size !== this.cubeMapSize) {
            this.cubeMapSize = size;
            
            // 重新創建 CubeMap FBO
            this.frameBuffer.delete(this.cubeMapName);
            this.initDynamicCubeMap();
            
            console.log(`Dynamic CubeMap size changed to: ${size}x${size}`);
        }
    }
    
    // 檢查動態反射是否就緒
    isReady() {
        return this.frameBuffer && 
               this.frameBuffer.hasFBO && 
               this.frameBuffer.hasFBO(this.cubeMapName) &&
               this.sceneObjects &&
               this.shaderManager.hasProgram('phong');
    }
    
    // 獲取渲染統計
    getStats() {
        return {
            cubeMapSize: this.cubeMapSize,
            renderCalls: this.renderCalls,
            facesPerRender: 6,
            totalFaceRenders: this.renderCalls * 6,
            ready: this.isReady(),
            hasTextureManager: !!this.textureManager
        };
    }
    
    // 重置統計
    resetStats() {
        this.renderCalls = 0;
    }
    
    // 獲取動態反射狀態
    getStatus() {
        return {
            ready: this.isReady(),
            cubeMapSize: this.cubeMapSize,
            renderCalls: this.renderCalls,
            hasFBO: this.frameBuffer ? this.frameBuffer.hasFBO(this.cubeMapName) : false,
            hasSceneObjects: !!this.sceneObjects,
            hasTextureManager: !!this.textureManager,
            cubeMapCameras: this.cubeMapCameras.length
        };
    }
    
    // 測試渲染（除錯用）
    testRender() {
        console.log('=== DYNAMIC REFLECTION TEST ===');
        console.log('Status:', this.getStatus());
        
        if (!this.isReady()) {
            console.error('Dynamic reflection not ready for testing');
            return false;
        }
        
        // 測試從原點渲染
        const testPosition = [0, 50, 0];
        const success = this.renderCubeMap(testPosition);
        
        console.log('Test render result:', success);
        console.log('Dynamic CubeMap texture:', !!this.getDynamicCubeMap());
        
        return success;
    }
    
    // 清理資源
    cleanup() {
        if (this.frameBuffer && this.frameBuffer.delete) {
            this.frameBuffer.delete(this.cubeMapName);
        }
        
        this.sceneObjects = null;
        this.textureManager = null;
        this.renderCalls = 0;
        
        // 清理攝影機
        this.cubeMapCameras.forEach(cameraSetup => {
            if (cameraSetup.camera) {
                // Camera 物件通常不需要特別清理
                cameraSetup.camera = null;
            }
        });
        this.cubeMapCameras.length = 0;
        
        console.log('Dynamic reflection renderer cleaned up');
    }
    
    // 重置動態反射系統
    reset() {
        this.renderCalls = 0;
        
        // 重新初始化 CubeMap
        if (this.frameBuffer) {
            this.frameBuffer.delete(this.cubeMapName);
            this.initDynamicCubeMap();
        }
        
        console.log('Dynamic reflection renderer reset');
    }
    
    // 除錯：列出場景物件
    listSceneObjects() {
        console.log('=== DYNAMIC REFLECTION SCENE OBJECTS ===');
        if (!this.sceneObjects) {
            console.log('No scene objects set');
            return;
        }
        
        console.log('Tank:', !!this.sceneObjects.tank);
        console.log('Targets:', !!this.sceneObjects.targets);
        console.log('Bullets:', !!this.sceneObjects.bullets);
        console.log('Scene:', !!this.sceneObjects.scene);
        console.log('Lighting:', !!this.sceneObjects.lighting);
        console.log('TextureManager:', !!this.getTextureManager());
        console.log('=== END SCENE OBJECTS ===');
    }
}
