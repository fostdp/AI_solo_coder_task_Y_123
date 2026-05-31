class DetachmentDynamics {
    constructor(physicsConfig, spreadingModel) {
        this.physics = physicsConfig || PhysicsConfig.getInstance();
        this.spreadingModel = spreadingModel || new SpreadingCoefficientModel(this.physics);
    }

    calculatePinningForce(bubble, localCurrentDensity, contactAngle) {
        const basePinningStrength = 1e-6;
        const currentFactor = this.calculateCurrentPinningFactor(localCurrentDensity);
        const contactLineLength = bubble.contactLineLength || (2 * Math.PI * bubble.radius * Math.sin(contactAngle));
        const roughnessFactor = this.calculateRoughnessFactor(localCurrentDensity);
        
        return basePinningStrength * currentFactor * contactLineLength * roughnessFactor;
    }

    calculateCurrentPinningFactor(localCurrentDensity) {
        const referenceCurrent = 1000;
        const currentRatio = localCurrentDensity / referenceCurrent;
        const pinningExponent = 0.3;
        return Math.pow(currentRatio, pinningExponent);
    }

    calculateRoughnessFactor(localCurrentDensity) {
        const currentFactor = Math.min(localCurrentDensity / 5000, 1);
        return 1 + 0.5 * currentFactor;
    }

    calculateBuoyancyForce(bubble) {
        const volume = bubble.volume || ((4 / 3) * Math.PI * Math.pow(bubble.radius, 3));
        const volumeM3 = volume * 1e-9;
        return this.physics.getDeltaRho() * this.physics.gravity * volumeM3;
    }

    calculateDragForce(bubble, flowVelocity) {
        const radiusM = bubble.radius * 1e-3;
        const velocity = Math.abs(flowVelocity);
        const reynolds = (2 * radiusM * velocity * this.physics.liquidDensity) / this.physics.viscosity;
        
        let dragCoeff;
        if (reynolds < 1) {
            dragCoeff = 24 / Math.max(reynolds, 0.01);
        } else if (reynolds < 1000) {
            dragCoeff = 18.5 / Math.pow(reynolds, 0.6);
        } else {
            dragCoeff = 0.445;
        }
        
        return 0.5 * dragCoeff * this.physics.liquidDensity * 
               Math.PI * radiusM * radiusM * velocity * velocity;
    }

    calculateSurfaceTensionForce(bubble, contactAngle) {
        const radiusM = bubble.radius * 1e-3;
        const perimeter = 2 * Math.PI * radiusM * Math.sin(contactAngle);
        return this.physics.surfaceTension * perimeter * Math.sin(contactAngle);
    }

    calculateForceBalance(bubble, localCurrentDensity, contactAngle, flowVelocity) {
        const buoyancy = this.calculateBuoyancyForce(bubble);
        const pinning = this.calculatePinningForce(bubble, localCurrentDensity, contactAngle);
        const drag = this.calculateDragForce(bubble, flowVelocity);
        const surfaceTension = this.calculateSurfaceTensionForce(bubble, contactAngle);
        
        const upwardForce = buoyancy + drag;
        const downwardForce = pinning + surfaceTension;
        
        return {
            buoyancyForce: buoyancy,
            pinningForce: pinning,
            dragForce: drag,
            surfaceTensionForce: surfaceTension,
            upwardForce: upwardForce,
            downwardForce: downwardForce,
            netForce: upwardForce - downwardForce,
            forceRatio: upwardForce / Math.max(downwardForce, 1e-12)
        };
    }

    shouldDetach(bubble, localCurrentDensity, contactAngle, flowVelocity) {
        if (bubble.isFilm) {
            return this.shouldFilmDetach(bubble, localCurrentDensity, flowVelocity);
        }
        
        const forces = this.calculateForceBalance(bubble, localCurrentDensity, contactAngle, flowVelocity);
        const detachmentThreshold = 1.1;
        
        return forces.forceRatio > detachmentThreshold;
    }

    shouldFilmDetach(film, localCurrentDensity, flowVelocity) {
        const criticalHeight = 35 + 10 * (localCurrentDensity / 5000);
        const flowFactor = flowVelocity / 0.1;
        
        return film.height > criticalHeight / (1 + 0.5 * flowFactor);
    }

    calculateDetachmentRadius(localCurrentDensity, contactAngle) {
        const effectiveAngle = Math.max(contactAngle, 0.01);
        const contactAngleFactor = 0.5 + 0.5 * Math.pow(effectiveAngle / (Math.PI / 2), 0.7);
        const baseRadius = 15 * contactAngleFactor;
        
        const currentRatio = localCurrentDensity / 1000;
        const detachmentPinningFactor = Math.pow(currentRatio, -0.25);
        const marangoniEffect = Math.exp(-localCurrentDensity / 3000);
        
        return Math.max(3, Math.min(30, baseRadius * detachmentPinningFactor * (0.7 + 0.3 * marangoniEffect)));
    }

    calculateDetachmentFrequency(bubbleCount, currentDensity, contactAngle) {
        const baseFrequency = 1;
        const currentFactor = currentDensity / 1000;
        const contactFactor = this.calculateContactAngleDetachmentFactor(contactAngle);
        
        return baseFrequency * currentFactor * contactFactor;
    }

    calculateContactAngleDetachmentFactor(contactAngle) {
        const angleDeg = contactAngle * 180 / Math.PI;
        
        if (angleDeg < 10) {
            return 0.3;
        } else if (angleDeg < 30) {
            return 0.7;
        } else if (angleDeg < 60) {
            return 1.0;
        } else {
            return 1.3;
        }
    }

    detachBubble(bubble, flowVelocity) {
        bubble.detached = true;
        bubble.pinningForce = 0;
        
        const direction = bubble.electrode === 'anode' ? 1 : -1;
        bubble.vy = direction * (30 + Math.random() * 20);
        bubble.vx = flowVelocity * 50 + (Math.random() - 0.5) * 10;
        
        bubble.detachmentTime = Date.now();
        bubble.detachmentRadius = bubble.radius;
        
        return bubble;
    }

    detachFilmBubbles(film, electrode, count = 3) {
        const bubbles = [];
        const direction = electrode === 'anode' ? 1 : -1;
        
        for (let i = 0; i < count; i++) {
            const x = film.x - film.width / 2 + Math.random() * film.width;
            
            bubbles.push({
                id: Date.now() + i,
                x: x,
                y: film.y + direction * film.height / 2,
                radius: 5 + Math.random() * 8,
                electrode: electrode,
                detached: true,
                isFilm: false,
                isPorous: false,
                vx: (Math.random() - 0.5) * 20,
                vy: direction * (30 + Math.random() * 20),
                detachmentTime: Date.now(),
                detachmentRadius: 5 + Math.random() * 8
            });
        }
        
        film.height = Math.max(10, film.height * 0.5);
        film.width = Math.max(30, film.width * 0.7);
        
        return bubbles;
    }

    calculateDetachmentStatistics(bubbles) {
        const detachedBubbles = bubbles.filter(b => b.detached && b.detachmentTime);
        const recentlyDetached = detachedBubbles.filter(b => 
            Date.now() - b.detachmentTime < 1000
        );
        
        const detachmentRadii = recentlyDetached.map(b => b.detachmentRadius || b.radius);
        
        return {
            totalDetached: detachedBubbles.length,
            recentDetachmentCount: recentlyDetached.length,
            meanDetachmentRadius: detachmentRadii.length > 0 ? 
                detachmentRadii.reduce((a, b) => a + b, 0) / detachmentRadii.length : 0,
            detachmentRate: recentlyDetached.length
        };
    }

    calculateCriticalNucleationSize(localCurrentDensity, contactAngle) {
        const surfaceEnergy = this.physics.surfaceTension;
        const saturationRatio = 1 + localCurrentDensity / 2000;
        const kT = 4.11e-21;
        
        const criticalRadius = (2 * surfaceEnergy * this.physics.molarMassH2) /
                               (this.physics.gasDensity * 8.314 * 298 * Math.log(saturationRatio));
        
        return Math.max(1, criticalRadius * 1e9);
    }

    calculateMarangoniVelocity(bubble, currentDensityGradient) {
        const dGamma_dT = -0.00015;
        const dT_dx = currentDensityGradient * 1e-6;
        const marangoniStress = dGamma_dT * dT_dx;
        
        return marangoniStress * bubble.radius * 1e-3 / this.physics.viscosity;
    }

    getForceBalanceReport(bubble, localCurrentDensity, contactAngle, flowVelocity) {
        const forces = this.calculateForceBalance(bubble, localCurrentDensity, contactAngle, flowVelocity);
        const detachRadius = this.calculateDetachmentRadius(localCurrentDensity, contactAngle);
        
        return {
            forces: forces,
            detachmentRadius: detachRadius,
            currentRadius: bubble.radius,
            radiusRatio: bubble.radius / detachRadius,
            willDetach: forces.forceRatio > 1.1,
            pinningFactor: this.calculateCurrentPinningFactor(localCurrentDensity)
        };
    }
}

window.DetachmentDynamics = DetachmentDynamics;
