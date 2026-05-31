class BubbleSimulation {
    constructor() {
        this.canvas = document.getElementById('simulationCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.setupCanvas();
        
        this.isRunning = false;
        this.animationId = null;
        this.lastTime = 0;
        this.elapsedTime = 0;
        
        this.currentDensity = 1000;
        this.flowRate = 0.1;
        this.nucleationRateCoeff = 1.0;
        this.contactAngle = Math.PI / 6;
        this.currentParameterId = null;
        
        this.bubbles = [];
        
        this.timeSeriesData = [];
        this.timeSeriesInterval = 0.5;
        this.lastTimeSeriesSave = 0;
        this.autoSaveTimeSeries = true;
        
        this.offscreenCanvas = document.createElement('canvas');
        this.offscreenCtx = this.offscreenCanvas.getContext('2d');
        this.bubbleRenderBatchSize = 50;
        
        this.physics = PhysicsConfig.getInstance();
        this.spreadingModel = new SpreadingCoefficientModel(this.physics);
        this.nucleationDynamics = new NucleationDynamics(this.physics, this.spreadingModel);
        this.growthDynamics = new GrowthDynamics(this.physics, this.spreadingModel);
        this.detachmentDynamics = new DetachmentDynamics(this.physics, this.spreadingModel);
        
        this.channelWidth = 0;
        this.channelHeight = 0;
        this.channelX = 0;
        this.channelY = 0;
        this.anodeY = 0;
        this.cathodeY = 0;
        
        this.setupGeometry();
        this.setupEventListeners();
        this.drawStaticScene();
        this.updateContactAngleHint(30);
    }
    
    setupCanvas() {
        const container = this.canvas.parentElement;
        this.canvas.width = container.clientWidth;
        this.canvas.height = 500;
        
        const resizeObserver = new ResizeObserver(() => {
            this.canvas.width = container.clientWidth;
            this.setupGeometry();
            this.drawStaticScene();
        });
        resizeObserver.observe(container);
    }
    
    setupGeometry() {
        const padding = 50;
        this.channelWidth = this.canvas.width - 2 * padding;
        this.channelHeight = this.canvas.height - 2 * padding;
        this.channelX = padding;
        this.channelY = padding;
        
        this.anodeY = this.channelY + this.channelHeight * 0.25;
        this.cathodeY = this.channelY + this.channelHeight * 0.75;
    }
    
    setupEventListeners() {
        document.getElementById('startBtn').addEventListener('click', () => this.start());
        document.getElementById('pauseBtn').addEventListener('click', () => this.pause());
        document.getElementById('resetBtn').addEventListener('click', () => this.reset());
        
        document.getElementById('currentDensity').addEventListener('input', (e) => {
            this.currentDensity = parseFloat(e.target.value);
            document.getElementById('currentDensityValue').textContent = this.currentDensity;
        });
        
        document.getElementById('flowRate').addEventListener('input', (e) => {
            this.flowRate = parseFloat(e.target.value);
            document.getElementById('flowRateValue').textContent = this.flowRate.toFixed(2);
        });
        
        document.getElementById('nucleationRate').addEventListener('input', (e) => {
            this.nucleationRateCoeff = parseFloat(e.target.value);
            document.getElementById('nucleationRateValue').textContent = this.nucleationRateCoeff.toFixed(1);
        });

        document.getElementById('contactAngle').addEventListener('input', (e) => {
            this.contactAngle = parseFloat(e.target.value) * Math.PI / 180;
            document.getElementById('contactAngleValue').textContent = e.target.value;
            this.updateContactAngleHint(parseFloat(e.target.value));
        });
        
        document.getElementById('saveSnapshotBtn').addEventListener('click', () => this.saveSnapshot());
        document.getElementById('loadSnapshotsBtn').addEventListener('click', () => this.loadSnapshots());
        
        const modal = document.getElementById('snapshotModal');
        const closeBtn = modal.querySelector('.close');
        closeBtn.addEventListener('click', () => {
            modal.style.display = 'none';
        });
        
        window.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.style.display = 'none';
            }
        });
    }
    
    start() {
        if (!this.isRunning) {
            this.isRunning = true;
            this.lastTime = performance.now();
            this.saveParameters();
            this.animate();
        }
    }
    
    pause() {
        this.isRunning = false;
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
    }
    
    reset() {
        this.pause();
        this.bubbles = [];
        this.currentParameterId = null;
        this.nucleationDynamics.bubbleIdCounter = 0;
        this.elapsedTime = 0;
        this.lastTimeSeriesSave = 0;
        this.timeSeriesData = [];
        this.updateStats();
        this.drawStaticScene();
    }
    
    async saveParameters() {
        try {
            const response = await fetch('/api/parameters', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    currentDensity: this.currentDensity,
                    flowRate: this.flowRate,
                    contactAngle: this.contactAngle * 180 / Math.PI,
                    nucleationRate: this.nucleationRateCoeff
                })
            });
            const data = await response.json();
            this.currentParameterId = data.id;
        } catch (error) {
            console.error('保存参数失败:', error);
        }
    }
    
    async saveSnapshot() {
        const snapshotData = this.getSnapshotData();
        
        try {
            const response = await fetch('/api/snapshots', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    parameterId: this.currentParameterId,
                    bubbleCount: snapshotData.bubbleCount,
                    coverageRate: snapshotData.coverageRate,
                    anodeCoverage: snapshotData.anodeCoverage,
                    cathodeCoverage: snapshotData.cathodeCoverage,
                    pressureDrop: snapshotData.pressureDrop,
                    voidFraction: snapshotData.voidFraction,
                    detachmentRadius: snapshotData.detachmentRadius,
                    spreadingCoefficient: snapshotData.spreadingCoefficient,
                    meanRadius: snapshotData.sizeDistribution.meanRadius,
                    medianRadius: snapshotData.sizeDistribution.medianRadius,
                    stdDevRadius: snapshotData.sizeDistribution.stdDevRadius,
                    sizeDistribution: snapshotData.sizeDistribution,
                    spatialStatistics: snapshotData.spatialStatistics,
                    growthStatistics: snapshotData.growthStatistics,
                    bubbleData: snapshotData.bubbles
                })
            });
            const result = await response.json();
            alert(result.message);
        } catch (error) {
            console.error('保存快照失败:', error);
            alert('保存快照失败');
        }
    }
    
    async loadSnapshots() {
        try {
            const response = await fetch('/api/snapshots');
            const snapshots = await response.json();
            this.displaySnapshots(snapshots);
        } catch (error) {
            console.error('加载快照失败:', error);
        }
    }
    
    displaySnapshots(snapshots) {
        const modal = document.getElementById('snapshotModal');
        const listContainer = document.getElementById('snapshotList');
        
        if (snapshots.length === 0) {
            listContainer.innerHTML = '<p style="text-align: center; color: #666;">暂无历史快照</p>';
        } else {
            listContainer.innerHTML = snapshots.map(snap => `
                <div class="snapshot-item" data-id="${snap.id}">
                    <button class="delete-snapshot" data-id="${snap.id}">删除</button>
                    <h4>快照 #${snap.id} - ${new Date(snap.timestamp).toLocaleString()}</h4>
                    <div class="snapshot-stats">
                        <span>⚡ ${snap.currentDensity?.toFixed(0) || '-'} A/m²</span>
                        <span>🌊 ${snap.flowRate?.toFixed(2) || '-'} m/s</span>
                        <span>📐 ${snap.contactAngle?.toFixed(0) || '-'}°</span>
                        <span>🫧 ${snap.bubbleCount} 个</span>
                    </div>
                    <div class="snapshot-stats" style="margin-top: 8px; font-size: 0.8rem;">
                        <span>📊 阳 ${((snap.anodeCoverage || snap.coverageRate/2) * 100).toFixed(1)}%</span>
                        <span>📊 阴 ${((snap.cathodeCoverage || snap.coverageRate/2) * 100).toFixed(1)}%</span>
                        <span>📏 R̄ ${snap.meanRadius?.toFixed(1) || '-'} px</span>
                        <span>📉 ${snap.pressureDrop?.toFixed(1) || '-'} Pa</span>
                        <span>🔬 脱离 ${snap.detachmentRadius?.toFixed(1) || '-'} px</span>
                    </div>
                    ${snap.sizeDistribution ? `
                    <div class="snapshot-detail" style="margin-top: 8px; padding: 8px; background: #f5f7ff; border-radius: 5px; display: none;">
                        <strong>尺寸分布:</strong> 脱离 ${snap.sizeDistribution.totalDetached || 0} | 附着 ${snap.sizeDistribution.totalAttached || 0} | 气膜 ${snap.sizeDistribution.filmCount || 0}
                        <br>
                        <strong>空泡率:</strong> ${((snap.voidFraction || 0) * 100).toFixed(2)}% | 
                        <strong>铺展系数:</strong> ${snap.spreadingCoefficient?.toFixed(4) || '-'}
                    </div>
                    ` : ''}
                </div>
            `).join('');
            
            listContainer.querySelectorAll('.snapshot-item').forEach(item => {
                item.addEventListener('click', (e) => {
                    if (!e.target.classList.contains('delete-snapshot')) {
                        const detail = item.querySelector('.snapshot-detail');
                        if (detail) {
                            detail.style.display = detail.style.display === 'none' ? 'block' : 'none';
                        }
                        this.loadSnapshot(parseInt(item.dataset.id));
                    }
                });
            });
            
            listContainer.querySelectorAll('.delete-snapshot').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.deleteSnapshot(parseInt(btn.dataset.id));
                });
            });
        }
        
        modal.style.display = 'block';
    }
    
    async loadSnapshot(id) {
        try {
            const response = await fetch(`/api/snapshots/${id}`);
            const snapshot = await response.json();
            
            this.pause();
            this.bubbles = snapshot.bubbleData.map(b => ({
                ...b,
                id: this.nucleationDynamics.bubbleIdCounter++
            }));
            
            this.currentDensity = snapshot.currentDensity || this.currentDensity;
            this.flowRate = snapshot.flowRate || this.flowRate;
            if (snapshot.contactAngle !== undefined) {
                this.contactAngle = snapshot.contactAngle * Math.PI / 180;
            }
            
            document.getElementById('currentDensity').value = this.currentDensity;
            document.getElementById('currentDensityValue').textContent = this.currentDensity;
            document.getElementById('flowRate').value = this.flowRate;
            document.getElementById('flowRateValue').textContent = this.flowRate.toFixed(2);
            if (snapshot.contactAngle !== undefined) {
                document.getElementById('contactAngle').value = snapshot.contactAngle;
                document.getElementById('contactAngleValue').textContent = snapshot.contactAngle;
                this.updateContactAngleHint(snapshot.contactAngle);
            }
            
            this.updateStats();
            this.drawStaticScene();
            this.drawBubbles();
            
            document.getElementById('snapshotModal').style.display = 'none';
        } catch (error) {
            console.error('加载快照失败:', error);
        }
    }
    
    async deleteSnapshot(id) {
        if (confirm('确定要删除这个快照吗？')) {
            try {
                await fetch(`/api/snapshots/${id}`, { method: 'DELETE' });
                this.loadSnapshots();
            } catch (error) {
                console.error('删除快照失败:', error);
            }
        }
    }
    
    getSnapshotData() {
        const coverage = this.calculateCoverage();
        const sizeDistribution = this.calculateBubbleSizeDistribution();
        const spatialStats = this.calculateSpatialStatistics();
        const growthStats = this.growthDynamics.getGrowthStatistics(this.bubbles);
        const voidFraction = this.calculateVoidFraction();
        const detachmentStats = this.detachmentDynamics.calculateDetachmentStatistics(this.bubbles);
        
        return {
            bubbleCount: this.bubbles.length,
            coverageRate: (coverage.anode + coverage.cathode) / 2,
            anodeCoverage: coverage.anode,
            cathodeCoverage: coverage.cathode,
            pressureDrop: this.calculatePressureDrop(),
            voidFraction: voidFraction,
            
            sizeDistribution: sizeDistribution,
            spatialStatistics: spatialStats,
            growthStatistics: growthStats,
            detachmentStatistics: detachmentStats,
            
            currentDensity: this.currentDensity,
            flowRate: this.flowRate,
            contactAngle: this.contactAngle * 180 / Math.PI,
            nucleationRate: this.nucleationRateCoeff,
            detachmentRadius: this.detachmentDynamics.calculateDetachmentRadius(this.currentDensity, this.contactAngle),
            spreadingCoefficient: this.spreadingModel.calculate(this.contactAngle),
            
            bubbles: this.bubbles.map(b => ({
                x: b.x,
                y: b.y,
                radius: b.radius,
                electrode: b.electrode,
                detached: b.detached,
                isFilm: b.isFilm || false,
                isPorous: b.isPorous || false,
                width: b.width || 0,
                height: b.height || 0,
                growthRate: b.growthRate || 0,
                volume: b.volume || 0,
                contactLineLength: b.contactLineLength || 0,
                pinningForce: b.pinningForce || 0
            }))
        };
    }
    
    animate(currentTime = 0) {
        if (!this.isRunning) return;
        
        const deltaTime = (currentTime - this.lastTime) / 1000;
        this.lastTime = currentTime;
        this.elapsedTime += deltaTime;
        
        this.update(deltaTime);
        this.draw();
        this.updateStats();
        
        if (this.autoSaveTimeSeries && this.elapsedTime - this.lastTimeSeriesSave >= this.timeSeriesInterval) {
            this.collectTimeSeriesData();
            this.lastTimeSeriesSave = this.elapsedTime;
        }
        
        this.animationId = requestAnimationFrame((t) => this.animate(t));
    }
    
    update(dt) {
        this.performNucleation(dt);
        this.performGrowth(dt);
        this.performDetachment(dt);
        this.moveDetachedBubbles(dt);
        this.removeOutOfBoundsBubbles();
    }

    collectTimeSeriesData() {
        const coverage = this.calculateCoverage();
        const sizeDist = this.calculateBubbleSizeDistribution();
        
        const dataPoint = {
            elapsedTime: this.elapsedTime,
            anodeCoverage: coverage.anode,
            cathodeCoverage: coverage.cathode,
            avgCoverage: (coverage.anode + coverage.cathode) / 2,
            pressureDrop: this.calculatePressureDrop(),
            bubbleCount: this.bubbles.length,
            detachedCount: this.bubbles.filter(b => b.detached).length,
            filmCount: this.bubbles.filter(b => b.isFilm).length,
            meanRadius: sizeDist.meanRadius,
            voidFraction: this.calculateVoidFraction()
        };
        
        this.timeSeriesData.push(dataPoint);
        
        if (this.currentParameterId && this.timeSeriesData.length >= 10) {
            this.flushTimeSeriesData();
        }
    }

    async flushTimeSeriesData() {
        if (!this.currentParameterId || this.timeSeriesData.length === 0) return;
        
        const dataToSave = [...this.timeSeriesData];
        this.timeSeriesData = [];
        
        try {
            await fetch('/api/timeseries/batch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    parameterId: this.currentParameterId,
                    dataPoints: dataToSave
                })
            });
        } catch (error) {
            console.error('保存时间序列数据失败:', error);
            this.timeSeriesData.unshift(...dataToSave);
        }
    }

    async loadTimeSeriesStats(parameterId) {
        try {
            const response = await fetch(`/api/timeseries/stats/${parameterId}`);
            return await response.json();
        } catch (error) {
            console.error('加载时间序列统计失败:', error);
            return null;
        }
    }

    performNucleation(dt) {
        const wettability = this.spreadingModel.getWettabilityState(this.contactAngle);
        const nucleationProb = this.nucleationDynamics.calculateNucleationProbability(
            this.currentDensity, this.contactAngle, dt, this.nucleationRateCoeff
        );
        
        const electrodes = ['anode', 'cathode'];
        
        electrodes.forEach(electrode => {
            const y = electrode === 'anode' ? this.anodeY : this.cathodeY;
            
            if (wettability.filmForming) {
                this.nucleateGasFilm(electrode, y, nucleationProb);
            } else if (wettability.porous) {
                if (Math.random() < nucleationProb * 1.5) {
                    const x = this.nucleationDynamics.findAvailableNucleationSite(
                        this.bubbles, electrode, this.channelX, this.channelWidth, 8
                    );
                    if (x) {
                        const cluster = this.nucleationDynamics.nucleateBubbleCluster(
                            electrode, x, y, this.currentDensity, this.contactAngle,
                            Math.floor(Math.random() * 3) + 2
                        );
                        this.bubbles.push(...cluster);
                    }
                }
            } else {
                if (Math.random() < nucleationProb) {
                    const x = this.nucleationDynamics.findAvailableNucleationSite(
                        this.bubbles, electrode, this.channelX, this.channelWidth, 15
                    );
                    if (x) {
                        const bubble = this.nucleationDynamics.nucleateBubble(
                            electrode, x, y, this.currentDensity, this.contactAngle
                        );
                        this.bubbles.push(bubble);
                    }
                }
            }
        });
    }

    nucleateGasFilm(electrode, y, probability) {
        const existingFilm = this.bubbles.find(b => 
            b.isFilm && b.electrode === electrode && !b.detached
        );
        
        if (!existingFilm) {
            const centerX = this.channelX + this.channelWidth / 2;
            const film = this.nucleationDynamics.nucleateGasFilm(
                electrode, centerX, y, this.currentDensity, this.contactAngle
            );
            this.bubbles.push(film);
        }
    }

    performGrowth(dt) {
        this.bubbles.forEach(bubble => {
            if (!bubble.detached) {
                this.growthDynamics.growBubble(bubble, dt, this.currentDensity, this.contactAngle);
            }
        });
    }

    performDetachment(dt) {
        const newBubbles = [];
        
        this.bubbles.forEach(bubble => {
            if (!bubble.detached) {
                const localCurrent = this.nucleationDynamics.calculateLocalCurrentDensity(
                    this.currentDensity, this.calculateSingleElectrodeCoverage(bubble.electrode)
                );
                
                bubble.localCurrentDensity = localCurrent;
                bubble.pinningForce = this.detachmentDynamics.calculatePinningForce(
                    bubble, localCurrent, this.contactAngle
                );
                
                if (bubble.isFilm) {
                    if (this.detachmentDynamics.shouldFilmDetach(bubble, localCurrent, this.flowRate)) {
                        const detached = this.detachmentDynamics.detachFilmBubbles(
                            bubble, bubble.electrode, Math.floor(Math.random() * 3) + 2
                        );
                        newBubbles.push(...detached);
                    }
                } else {
                    if (this.detachmentDynamics.shouldDetach(bubble, localCurrent, this.contactAngle, this.flowRate)) {
                        this.detachmentDynamics.detachBubble(bubble, this.flowRate);
                    }
                }
            }
        });
        
        this.bubbles.push(...newBubbles);
    }
    
    moveDetachedBubbles(dt) {
        this.bubbles.forEach(bubble => {
            if (bubble.detached) {
                const direction = bubble.electrode === 'anode' ? 1 : -1;
                const buoyancy = direction * 50;
                bubble.vy += buoyancy * dt;
                
                const drag = 0.98;
                bubble.vx *= drag;
                bubble.vy *= drag;
                
                bubble.vx += (this.flowRate * 50 - bubble.vx) * 0.1;
                
                bubble.x += bubble.vx * dt * 60;
                bubble.y += bubble.vy * dt * 60;
                
                if (bubble.y < this.channelY + bubble.radius) {
                    bubble.y = this.channelY + bubble.radius;
                    bubble.vy = Math.abs(bubble.vy) * 0.3;
                }
                if (bubble.y > this.channelY + this.channelHeight - bubble.radius) {
                    bubble.y = this.channelY + this.channelHeight - bubble.radius;
                    bubble.vy = -Math.abs(bubble.vy) * 0.3;
                }
            }
        });
    }
    
    removeOutOfBoundsBubbles() {
        this.bubbles = this.bubbles.filter(bubble => 
            bubble.x < this.channelX + this.channelWidth + 50
        );
    }
    
    calculateSingleElectrodeCoverage(electrode) {
        const electrodeBubbles = this.bubbles.filter(b => !b.detached && b.electrode === electrode);
        let totalCoverage = 0;
        electrodeBubbles.forEach(bubble => {
            if (bubble.isFilm) {
                totalCoverage += bubble.width * bubble.height;
            } else {
                totalCoverage += Math.PI * bubble.radius * bubble.radius;
            }
        });
        const maxCoverage = this.channelWidth * 20;
        return Math.min(totalCoverage / maxCoverage, 1);
    }

    calculateCoverage() {
        return {
            anode: this.calculateSingleElectrodeCoverage('anode'),
            cathode: this.calculateSingleElectrodeCoverage('cathode')
        };
    }
    
    calculatePressureDrop() {
        const voidFraction = this.calculateVoidFraction();
        const channelLength = 1;
        const hydraulicDiameter = 0.01;
        
        const mixtureDensity = this.physics.liquidDensity * (1 - voidFraction) + 
                               this.physics.gasDensity * voidFraction;
        const mixtureViscosity = this.physics.viscosity * Math.pow(1 - voidFraction, -2.5);
        
        const reynolds = (mixtureDensity * this.flowRate * hydraulicDiameter) / mixtureViscosity;
        const frictionFactor = 64 / Math.max(reynolds, 100);
        
        const pressureDrop = frictionFactor * (channelLength / hydraulicDiameter) * 
                             0.5 * mixtureDensity * this.flowRate * this.flowRate;
        
        return pressureDrop * (1 + 10 * voidFraction);
    }
    
    calculateVoidFraction() {
        const channelVolume = this.channelWidth * this.channelHeight * 0.1;
        let bubbleVolume = 0;
        
        this.bubbles.forEach(bubble => {
            if (bubble.isFilm) {
                bubbleVolume += bubble.width * bubble.height * 10;
            } else {
                bubbleVolume += (4/3) * Math.PI * Math.pow(bubble.radius, 3);
            }
        });
        
        return Math.min(bubbleVolume / channelVolume, 0.5);
    }

    calculateBubbleSizeDistribution() {
        const detachedBubbles = this.bubbles.filter(b => b.detached && !b.isFilm);
        const attachedBubbles = this.bubbles.filter(b => !b.detached && !b.isFilm);
        
        const bins = [0, 5, 10, 15, 20, 25, 30];
        const histogram = bins.map((bin, i) => {
            const nextBin = bins[i + 1] || Infinity;
            return {
                range: `${bin}-${nextBin === Infinity ? '+' : nextBin}`,
                count: detachedBubbles.filter(b => b.radius >= bin && b.radius < nextBin).length
            };
        });
        
        const radii = detachedBubbles.map(b => b.radius);
        const meanRadius = radii.length > 0 ? radii.reduce((a, b) => a + b, 0) / radii.length : 0;
        const variance = radii.length > 0 ? radii.reduce((a, b) => a + Math.pow(b - meanRadius, 2), 0) / radii.length : 0;
        
        const detachmentStats = this.detachmentDynamics.calculateDetachmentStatistics(this.bubbles);
        
        return {
            totalDetached: detachedBubbles.length,
            totalAttached: attachedBubbles.length,
            filmCount: this.bubbles.filter(b => b.isFilm).length,
            porousCount: this.bubbles.filter(b => b.isPorous).length,
            meanRadius: meanRadius,
            medianRadius: radii.length > 0 ? radii.sort((a, b) => a - b)[Math.floor(radii.length / 2)] : 0,
            stdDevRadius: Math.sqrt(variance),
            minRadius: radii.length > 0 ? Math.min(...radii) : 0,
            maxRadius: radii.length > 0 ? Math.max(...radii) : 0,
            meanDetachmentRadius: detachmentStats.meanDetachmentRadius,
            histogram: histogram
        };
    }

    calculateSpatialStatistics() {
        const electrodes = ['anode', 'cathode'];
        const spatialStats = {};
        
        electrodes.forEach(electrode => {
            const bubbles = this.bubbles.filter(b => b.electrode === electrode && !b.detached && !b.isFilm);
            
            if (bubbles.length >= 2) {
                let minDist = Infinity;
                let totalDist = 0;
                let pairCount = 0;
                
                for (let i = 0; i < bubbles.length; i++) {
                    for (let j = i + 1; j < bubbles.length; j++) {
                        const dist = Math.abs(bubbles[i].x - bubbles[j].x);
                        minDist = Math.min(minDist, dist);
                        totalDist += dist;
                        pairCount++;
                    }
                }
                
                spatialStats[electrode] = {
                    count: bubbles.length,
                    minNeighborDistance: minDist,
                    meanNeighborDistance: pairCount > 0 ? totalDist / pairCount : 0,
                    packingDensity: this.calculatePackingDensity(bubbles)
                };
            } else {
                spatialStats[electrode] = {
                    count: bubbles.length,
                    minNeighborDistance: 0,
                    meanNeighborDistance: 0,
                    packingDensity: 0
                };
            }
        });
        
        return spatialStats;
    }

    calculatePackingDensity(bubbles) {
        if (bubbles.length === 0) return 0;
        
        const totalArea = bubbles.reduce((sum, b) => sum + Math.PI * b.radius * b.radius, 0);
        const minX = Math.min(...bubbles.map(b => b.x - b.radius));
        const maxX = Math.max(...bubbles.map(b => b.x + b.radius));
        const bandWidth = maxX - minX;
        
        return bandWidth > 0 ? totalArea / (bandWidth * 20) : 0;
    }
    
    updateStats() {
        const coverage = this.calculateCoverage();
        const pressureDrop = this.calculatePressureDrop();
        const detachmentStats = this.detachmentDynamics.calculateDetachmentStatistics(this.bubbles);
        
        document.getElementById('bubbleCount').textContent = this.bubbles.length;
        document.getElementById('anodeCoverage').textContent = (coverage.anode * 100).toFixed(1) + '%';
        document.getElementById('cathodeCoverage').textContent = (coverage.cathode * 100).toFixed(1) + '%';
        document.getElementById('pressureDrop').textContent = pressureDrop.toFixed(1) + ' Pa';
    }

    updateContactAngleHint(angleDeg) {
        const hintEl = document.getElementById('contactHint');
        if (hintEl) {
            const wettability = this.spreadingModel.getWettabilityState(angleDeg * Math.PI / 180);
            hintEl.textContent = `(${wettability.name})`;
            hintEl.style.color = wettability.color;
        }
    }
    
    draw() {
        this.drawStaticScene();
        this.drawBubbles();
    }
    
    drawStaticScene() {
        const ctx = this.ctx;
        
        ctx.fillStyle = '#1a1a2e';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        
        this.drawElectrolyteFlow();
        
        ctx.strokeStyle = '#4a5568';
        ctx.lineWidth = 4;
        ctx.strokeRect(this.channelX, this.channelY, this.channelWidth, this.channelHeight);
        
        this.drawElectrode(this.anodeY, '#e53e3e', '阳极 (+) O₂');
        this.drawElectrode(this.cathodeY, '#3182ce', '阴极 (-) H₂');
        
        this.drawFlowArrows();
    }
    
    drawElectrolyteFlow() {
        const ctx = this.ctx;
        const gradient = ctx.createLinearGradient(
            this.channelX, this.channelY,
            this.channelX, this.channelY + this.channelHeight
        );
        gradient.addColorStop(0, 'rgba(49, 151, 149, 0.1)');
        gradient.addColorStop(0.5, 'rgba(79, 209, 197, 0.2)');
        gradient.addColorStop(1, 'rgba(49, 151, 149, 0.1)');
        
        ctx.fillStyle = gradient;
        ctx.fillRect(this.channelX, this.channelY, this.channelWidth, this.channelHeight);
    }
    
    drawElectrode(y, color, label) {
        const ctx = this.ctx;
        
        ctx.fillStyle = color;
        ctx.fillRect(this.channelX, y - 8, this.channelWidth, 16);
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.fillRect(this.channelX, y - 8, this.channelWidth, 4);
        
        ctx.fillStyle = 'white';
        ctx.font = 'bold 14px Arial';
        ctx.textAlign = 'left';
        ctx.fillText(label, this.channelX + 10, y - 15);
    }
    
    drawFlowArrows() {
        const ctx = this.ctx;
        const arrowY = this.channelY + this.channelHeight / 2;
        
        ctx.strokeStyle = 'rgba(79, 209, 197, 0.5)';
        ctx.lineWidth = 2;
        
        const arrowSpacing = 100;
        for (let x = this.channelX + 60; x < this.channelX + this.channelWidth - 30; x += arrowSpacing) {
            this.drawArrow(x, arrowY, 30);
        }
    }
    
    drawArrow(x, y, length) {
        const ctx = this.ctx;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + length, y);
        ctx.lineTo(x + length - 8, y - 5);
        ctx.moveTo(x + length, y);
        ctx.lineTo(x + length - 8, y + 5);
        ctx.stroke();
    }
    
    drawBubbles() {
        const ctx = this.ctx;
        
        const sphericalBubbles = { anode: [], cathode: [] };
        const porousBubbles = { anode: [], cathode: [] };
        const filmBubbles = [];
        
        this.bubbles.forEach(bubble => {
            if (bubble.isFilm) {
                filmBubbles.push(bubble);
            } else if (bubble.isPorous) {
                porousBubbles[bubble.electrode].push(bubble);
            } else {
                sphericalBubbles[bubble.electrode].push(bubble);
            }
        });
        
        filmBubbles.forEach(film => this.drawGasFilm(film));
        this.drawBubbleBatch(porousBubbles.anode, 'porous', 'anode');
        this.drawBubbleBatch(porousBubbles.cathode, 'porous', 'cathode');
        this.drawBubbleBatch(sphericalBubbles.anode, 'spherical', 'anode');
        this.drawBubbleBatch(sphericalBubbles.cathode, 'spherical', 'cathode');
    }

    drawBubbleBatch(bubbles, type, electrode) {
        if (bubbles.length === 0) return;
        
        const ctx = this.ctx;
        const colors = this.getBubbleColors(electrode);
        
        ctx.save();
        
        if (type === 'spherical') {
            this.drawSphericalBatch(ctx, bubbles, colors);
        } else if (type === 'porous') {
            this.drawPorousBatch(ctx, bubbles, colors);
        }
        
        ctx.restore();
    }

    getBubbleColors(electrode) {
        const isAnode = electrode === 'anode';
        return {
            fill: isAnode ? 'rgba(229, 62, 62, 0.7)' : 'rgba(49, 130, 206, 0.7)',
            stroke: isAnode ? 'rgba(229, 62, 62, 1)' : 'rgba(49, 130, 206, 1)',
            porousFill: isAnode ? 'rgba(229, 62, 62, 0.5)' : 'rgba(49, 130, 206, 0.5)',
            porousStroke: isAnode ? 'rgba(229, 62, 62, 0.8)' : 'rgba(49, 130, 206, 0.8)'
        };
    }

    drawSphericalBatch(ctx, bubbles, colors) {
        bubbles.forEach(bubble => {
            const gradient = ctx.createRadialGradient(
                bubble.x - bubble.radius * 0.3, bubble.y - bubble.radius * 0.3, 0,
                bubble.x, bubble.y, bubble.radius
            );
            gradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
            gradient.addColorStop(0.5, colors.fill);
            gradient.addColorStop(1, colors.stroke);
            
            ctx.beginPath();
            ctx.arc(bubble.x, bubble.y, bubble.radius, 0, Math.PI * 2);
            ctx.fillStyle = gradient;
            ctx.fill();
            ctx.strokeStyle = colors.stroke;
            ctx.lineWidth = 1;
            ctx.stroke();
        });
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        bubbles.forEach(bubble => {
            ctx.beginPath();
            ctx.arc(
                bubble.x - bubble.radius * 0.3,
                bubble.y - bubble.radius * 0.3,
                bubble.radius * 0.25,
                0, Math.PI * 2
            );
            ctx.fill();
        });
    }

    drawPorousBatch(ctx, bubbles, colors) {
        bubbles.forEach(bubble => {
            ctx.beginPath();
            ctx.arc(bubble.x, bubble.y, bubble.radius, 0, Math.PI * 2);
            ctx.fillStyle = colors.porousFill;
            ctx.fill();
        });
        
        ctx.strokeStyle = colors.porousStroke;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        bubbles.forEach(bubble => {
            ctx.beginPath();
            ctx.arc(bubble.x, bubble.y, bubble.radius, 0, Math.PI * 2);
            ctx.stroke();
        });
        ctx.setLineDash([]);
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        bubbles.forEach(bubble => {
            ctx.beginPath();
            ctx.arc(bubble.x, bubble.y, bubble.radius * 0.5, 0, Math.PI * 2);
            ctx.fill();
        });
    }

    drawGasFilm(film) {
        const ctx = this.ctx;
        const color = film.electrode === 'anode' ? 
            'rgba(229, 62, 62, 0.6)' : 'rgba(49, 130, 206, 0.6)';
        const strokeColor = film.electrode === 'anode' ?
            'rgba(229, 62, 62, 0.9)' : 'rgba(49, 130, 206, 0.9)';
        
        ctx.beginPath();
        const startX = film.x - film.width / 2;
        const endX = film.x + film.width / 2;
        const topY = film.electrode === 'anode' ? film.y + film.height : film.y - film.height;
        
        ctx.moveTo(startX, film.y);
        
        for (let x = startX; x <= endX; x += 5) {
            const waveOffset = Math.sin((x + performance.now() * 0.002) * 0.1) * 2;
            ctx.lineTo(x, topY + waveOffset);
        }
        
        ctx.lineTo(endX, film.y);
        ctx.lineTo(startX, film.y);
        ctx.closePath();
        
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2;
        ctx.stroke();
        
        for (let i = 0; i < 5; i++) {
            const x = startX + (film.width / 6) * (i + 1);
            const y = (film.y + topY) / 2 + (Math.random() - 0.5) * 10;
            ctx.beginPath();
            ctx.arc(x, y, 2, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.fill();
        }
    }

    drawPorousBubble(bubble) {
        const ctx = this.ctx;
        const color = bubble.electrode === 'anode' ? 
            'rgba(229, 62, 62, 0.5)' : 'rgba(49, 130, 206, 0.5)';
        const strokeColor = bubble.electrode === 'anode' ?
            'rgba(229, 62, 62, 0.8)' : 'rgba(49, 130, 206, 0.8)';
        
        ctx.beginPath();
        ctx.arc(bubble.x, bubble.y, bubble.radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
        
        ctx.beginPath();
        ctx.arc(bubble.x, bubble.y, bubble.radius * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.fill();
    }

    drawSphericalBubble(bubble) {
        const ctx = this.ctx;
        const color = bubble.electrode === 'anode' ? 
            'rgba(229, 62, 62, 0.7)' : 'rgba(49, 130, 206, 0.7)';
        const strokeColor = bubble.electrode === 'anode' ?
            'rgba(229, 62, 62, 1)' : 'rgba(49, 130, 206, 1)';
        
        ctx.beginPath();
        ctx.arc(bubble.x, bubble.y, bubble.radius, 0, Math.PI * 2);
        
        const gradient = ctx.createRadialGradient(
            bubble.x - bubble.radius * 0.3, bubble.y - bubble.radius * 0.3, 0,
            bubble.x, bubble.y, bubble.radius
        );
        gradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
        gradient.addColorStop(0.5, color);
        gradient.addColorStop(1, strokeColor);
        
        ctx.fillStyle = gradient;
        ctx.fill();
        
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1;
        ctx.stroke();
        
        ctx.beginPath();
        ctx.arc(
            bubble.x - bubble.radius * 0.3,
            bubble.y - bubble.radius * 0.3,
            bubble.radius * 0.25,
            0, Math.PI * 2
        );
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.fill();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.simulation = new BubbleSimulation();
});
