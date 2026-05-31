class NucleationDynamics {
    constructor(physicsConfig, spreadingModel) {
        this.physics = physicsConfig || PhysicsConfig.getInstance();
        this.spreadingModel = spreadingModel || new SpreadingCoefficientModel(this.physics);
        this.bubbleIdCounter = 0;
    }

    calculateNucleationRate(currentDensity, contactAngle, nucleationCoeff = 1.0) {
        const baseRate = 0.5;
        const currentFactor = currentDensity / 1000;
        
        const contactAngleFactor = this.calculateContactAngleNucleationFactor(contactAngle);
        const spreadingFactor = this.calculateSpreadingNucleationFactor(contactAngle);
        
        return baseRate * currentFactor * contactAngleFactor * spreadingFactor * nucleationCoeff;
    }

    calculateContactAngleNucleationFactor(contactAngle) {
        const angleDeg = contactAngle * 180 / Math.PI;
        
        if (angleDeg < 10) {
            return 2.0;
        } else if (angleDeg < 30) {
            return 1.5;
        } else if (angleDeg < 60) {
            return 1.0;
        } else {
            return 0.7;
        }
    }

    calculateSpreadingNucleationFactor(contactAngle) {
        const spreadingCoeff = this.spreadingModel.calculate(contactAngle);
        return 1 + Math.max(0, spreadingCoeff * 50);
    }

    calculateLocalCurrentDensity(globalCurrentDensity, bubbleCoverage) {
        const activeAreaRatio = Math.max(0.1, 1 - bubbleCoverage);
        return globalCurrentDensity / activeAreaRatio;
    }

    calculateNucleationSiteDensity(contactAngle, currentDensity) {
        const baseSites = 100;
        const wettability = this.spreadingModel.getWettabilityState(contactAngle);
        
        let siteMultiplier;
        if (wettability.filmForming) {
            siteMultiplier = 0.2;
        } else if (wettability.porous) {
            siteMultiplier = 2.0;
        } else {
            siteMultiplier = 1.0;
        }
        
        const currentFactor = 0.5 + 0.5 * (currentDensity / 5000);
        return baseSites * siteMultiplier * currentFactor;
    }

    nucleateBubble(electrode, x, y, currentDensity, contactAngle) {
        const wettability = this.spreadingModel.getWettabilityState(contactAngle);
        const localCurrent = this.calculateLocalCurrentDensity(currentDensity, 0.1);
        
        const bubble = {
            id: this.bubbleIdCounter++,
            x: x,
            y: y,
            radius: this.calculateInitialRadius(contactAngle),
            electrode: electrode,
            detached: false,
            isFilm: wettability.filmForming,
            isPorous: wettability.porous,
            growthRate: this.calculateInitialGrowthRate(localCurrent, electrode),
            vx: 0,
            vy: 0,
            creationTime: Date.now(),
            contactLineLength: 0,
            pinningForce: 0,
            localCurrentDensity: localCurrent,
            width: wettability.filmForming ? 50 : 0,
            height: wettability.filmForming ? 10 : 0
        };
        
        this.updateContactLineProperties(bubble, contactAngle);
        return bubble;
    }

    calculateInitialRadius(contactAngle) {
        const wettability = this.spreadingModel.getWettabilityState(contactAngle);
        
        if (wettability.filmForming) {
            return 5;
        } else if (wettability.porous) {
            return 1.5 + Math.random() * 1.5;
        } else {
            return 3;
        }
    }

    calculateInitialGrowthRate(localCurrentDensity, electrode) {
        const currentFactor = localCurrentDensity / 1000;
        const electrodeFactor = electrode === 'anode' ? 0.5 : 1.0;
        return 2 * currentFactor * electrodeFactor;
    }

    updateContactLineProperties(bubble, contactAngle) {
        if (bubble.isFilm) {
            bubble.contactLineLength = bubble.width || 50;
        } else {
            bubble.contactLineLength = 2 * Math.PI * bubble.radius * Math.sin(contactAngle);
        }
    }

    nucleateBubbleCluster(electrode, centerX, y, currentDensity, contactAngle, count = 3) {
        const bubbles = [];
        const spacing = 8 + Math.random() * 8;
        
        for (let i = 0; i < count; i++) {
            const offsetX = (i - (count - 1) / 2) * spacing + (Math.random() - 0.5) * 4;
            const x = centerX + offsetX;
            
            bubbles.push(this.nucleateBubble(
                electrode, x, y + (Math.random() - 0.5) * 3,
                currentDensity, contactAngle
            ));
        }
        
        return bubbles;
    }

    nucleateGasFilm(electrode, centerX, y, currentDensity, contactAngle) {
        const film = this.nucleateBubble(electrode, centerX, y, currentDensity, contactAngle);
        film.isFilm = true;
        film.width = 80 + Math.random() * 40;
        film.height = 8 + Math.random() * 4;
        film.radius = film.height / 2;
        return film;
    }

    shouldNucleate(probability, dt) {
        return Math.random() < probability * dt;
    }

    calculateNucleationProbability(currentDensity, contactAngle, dt, nucleationCoeff = 1.0) {
        const rate = this.calculateNucleationRate(currentDensity, contactAngle, nucleationCoeff);
        return 1 - Math.exp(-rate * dt);
    }

    findAvailableNucleationSite(existingBubbles, electrode, channelX, channelWidth, minDist = 15) {
        const y = electrode === 'anode' ? 0 : 1;
        let attempts = 0;
        const maxAttempts = 20;
        
        while (attempts < maxAttempts) {
            const x = channelX + Math.random() * channelWidth;
            
            const tooClose = existingBubbles.some(b => 
                !b.detached && b.electrode === electrode &&
                Math.abs(b.x - x) < minDist
            );
            
            if (!tooClose) {
                return x;
            }
            attempts++;
        }
        
        return null;
    }

    getStatistics(bubbles) {
        const nucleated = bubbles.filter(b => !b.detached);
        const filmBubbles = bubbles.filter(b => b.isFilm);
        const porousBubbles = bubbles.filter(b => b.isPorous);
        
        return {
            totalNucleated: nucleated.length,
            filmCount: filmBubbles.length,
            porousCount: porousBubbles.length,
            sphericalCount: nucleated.length - filmBubbles.length - porousBubbles.length
        };
    }
}

window.NucleationDynamics = NucleationDynamics;
