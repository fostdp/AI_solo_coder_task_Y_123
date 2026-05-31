class GrowthDynamics {
    constructor(physicsConfig, spreadingModel) {
        this.physics = physicsConfig || PhysicsConfig.getInstance();
        this.spreadingModel = spreadingModel || new SpreadingCoefficientModel(this.physics);
    }

    calculateGrowthRate(bubble, currentDensity, contactAngle) {
        if (bubble.detached) {
            return 0;
        }

        if (bubble.isFilm) {
            return this.calculateFilmGrowthRate(bubble, currentDensity, contactAngle);
        }

        const faradaicRate = this.calculateFaradaicGrowthRate(bubble, currentDensity);
        const diffusionRate = this.calculateDiffusionGrowthRate(bubble, currentDensity);
        const contactAngleFactor = this.calculateContactAngleGrowthFactor(contactAngle);
        
        return (faradaicRate + diffusionRate) * contactAngleFactor;
    }

    calculateFaradaicGrowthRate(bubble, currentDensity) {
        const currentFactor = currentDensity / 1000;
        const electrodeFactor = bubble.electrode === 'anode' ? 0.5 : 1.0;
        const bubbleSizeFactor = 1 - Math.exp(-bubble.radius / 10);
        
        return 2 * currentFactor * electrodeFactor * bubbleSizeFactor;
    }

    calculateDiffusionGrowthRate(bubble, currentDensity) {
        const supersaturation = currentDensity / 2000;
        const diffusionCoeff = 2e-9;
        const radiusMeters = bubble.radius * 0.001;
        
        const growthRateMeters = (diffusionCoeff * supersaturation) / radiusMeters;
        return growthRateMeters * 1000 * 10;
    }

    calculateContactAngleGrowthFactor(contactAngle) {
        const wettability = this.spreadingModel.getWettabilityState(contactAngle);
        
        if (wettability.filmForming) {
            return 1.5;
        } else if (wettability.porous) {
            return 0.8;
        } else {
            return 1.0;
        }
    }

    calculateFilmGrowthRate(film, currentDensity, contactAngle) {
        const spreadingCoeff = this.spreadingModel.calculate(contactAngle);
        const currentFactor = currentDensity / 1000;
        const spreadingFactor = 1 + Math.max(0, spreadingCoeff * 50);
        
        return {
            widthGrowth: 0.5 * currentFactor * spreadingFactor,
            heightGrowth: 0.1 * currentFactor
        };
    }

    growBubble(bubble, dt, currentDensity, contactAngle) {
        if (bubble.detached) {
            return;
        }

        if (bubble.isFilm) {
            const growth = this.calculateFilmGrowthRate(bubble, currentDensity, contactAngle);
            bubble.width = Math.min(bubble.width + growth.widthGrowth * dt * 60, 400);
            bubble.height = Math.min(bubble.height + growth.heightGrowth * dt * 60, 50);
            bubble.radius = bubble.height / 2;
        } else {
            const growthRate = this.calculateGrowthRate(bubble, currentDensity, contactAngle);
            bubble.radius += growthRate * dt * 60;
            bubble.radius = Math.max(1, Math.min(bubble.radius, 50));
        }

        this.updateBubbleVolume(bubble);
        this.updateContactLineProperties(bubble, contactAngle);
    }

    updateBubbleVolume(bubble) {
        if (bubble.isFilm) {
            bubble.volume = bubble.width * bubble.height * 10;
        } else {
            bubble.volume = (4 / 3) * Math.PI * Math.pow(bubble.radius, 3);
        }
    }

    updateContactLineProperties(bubble, contactAngle) {
        if (bubble.isFilm) {
            bubble.contactLineLength = bubble.width;
        } else {
            bubble.contactLineLength = 2 * Math.PI * bubble.radius * Math.sin(contactAngle);
        }
        
        bubble.contactArea = Math.PI * Math.pow(bubble.radius * Math.sin(contactAngle), 2);
    }

    calculateGasProductionRate(currentDensity, electrodeArea) {
        const electronsPerMolecule = electrodeArea > 0 ? 2 : 4;
        const current = currentDensity * electrodeArea;
        const molesPerSecond = current / (electronsPerMolecule * this.physics.FARADAY);
        return molesPerSecond * this.physics.MOLAR_VOLUME * 1e6;
    }

    calculateSupersaturation(currentDensity, distanceFromElectrode) {
        const baseSupersaturation = currentDensity / 1000;
        const decayFactor = Math.exp(-distanceFromElectrode / 100);
        return 1 + baseSupersaturation * decayFactor;
    }

    calculateMassFlux(bubble, currentDensity) {
        const sherwoodNumber = 2 + 0.6 * Math.pow(bubble.radius * 0.1, 0.5) * Math.pow(1000, 0.33);
        const diffusionCoeff = 2e-9;
        const concentrationGradient = this.calculateSupersaturation(currentDensity, 10) - 1;
        
        return sherwoodNumber * diffusionCoeff * concentrationGradient / bubble.radius;
    }

    getGrowthStatistics(bubbles) {
        const growingBubbles = bubbles.filter(b => !b.detached && b.growthRate > 0);
        
        if (growingBubbles.length === 0) {
            return {
                meanGrowthRate: 0,
                maxGrowthRate: 0,
                minGrowthRate: 0,
                totalGrowthVolume: 0
            };
        }

        const growthRates = growingBubbles.map(b => b.growthRate);
        const totalVolume = growingBubbles.reduce((sum, b) => sum + (b.volume || 0), 0);

        return {
            meanGrowthRate: growthRates.reduce((a, b) => a + b, 0) / growthRates.length,
            maxGrowthRate: Math.max(...growthRates),
            minGrowthRate: Math.min(...growthRates),
            totalGrowthVolume: totalVolume,
            growingCount: growingBubbles.length
        };
    }

    calculateBubbleLifetime(bubble) {
        if (!bubble.creationTime) return 0;
        return (Date.now() - bubble.creationTime) / 1000;
    }

    predictFinalSize(bubble, contactAngle) {
        const detachmentRadius = this.calculateDetachmentRadius(contactAngle, bubble.localCurrentDensity || 1000);
        const growthRate = bubble.growthRate || 1;
        const timeToDetach = (detachmentRadius - bubble.radius) / growthRate;
        
        return {
            detachmentRadius: detachmentRadius,
            estimatedTimeToDetach: Math.max(0, timeToDetach)
        };
    }

    calculateDetachmentRadius(contactAngle, currentDensity) {
        const effectiveAngle = Math.max(contactAngle, 0.01);
        const contactAngleFactor = 0.5 + 0.5 * Math.pow(effectiveAngle / (Math.PI / 2), 0.7);
        const baseRadius = 15 * contactAngleFactor;
        
        const currentRatio = currentDensity / 1000;
        const pinningFactor = Math.pow(currentRatio, -0.25);
        
        return Math.max(3, Math.min(30, baseRadius * pinningFactor));
    }
}

window.GrowthDynamics = GrowthDynamics;
