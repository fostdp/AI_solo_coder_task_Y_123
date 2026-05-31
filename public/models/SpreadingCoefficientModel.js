class SpreadingCoefficientModel {
    constructor(physicsConfig) {
        this.physics = physicsConfig || PhysicsConfig.getInstance();
        this.surfaceEnergySolid = 0.5;
        this.surfaceEnergySolidVapor = 0.45;
    }

    calculate(contactAngle) {
        const gamma_LV = this.physics.surfaceTension;
        const gamma_SV = this.surfaceEnergySolidVapor;
        const gamma_SL = gamma_SV - gamma_LV * Math.cos(contactAngle);
        return gamma_SV - gamma_SL - gamma_LV;
    }

    getWettabilityState(contactAngle) {
        const spreadingCoeff = this.calculate(contactAngle);
        const angleDeg = contactAngle * 180 / Math.PI;

        if (spreadingCoeff > 0 || angleDeg < 10) {
            return {
                state: 'superhydrophilic',
                name: '超亲水-气膜形成',
                filmForming: true,
                porous: false,
                color: '#e53e3e'
            };
        } else if (angleDeg < 30) {
            return {
                state: 'hydrophilic',
                name: '亲水-多孔气泡',
                filmForming: false,
                porous: true,
                color: '#dd6b20'
            };
        } else if (angleDeg < 90) {
            return {
                state: 'moderate',
                name: '中等-球形气泡',
                filmForming: false,
                porous: false,
                color: '#38a169'
            };
        } else {
            return {
                state: 'hydrophobic',
                name: '疏水-大气泡',
                filmForming: false,
                porous: false,
                color: '#3182ce'
            };
        }
    }

    calculateFilmThickness(contactAngle, currentDensity) {
        const spreadingCoeff = this.calculate(contactAngle);
        const currentFactor = currentDensity / 1000;
        const baseThickness = 10;

        if (spreadingCoeff > 0) {
            return baseThickness * (1 + spreadingCoeff * 100) * (1 + 0.3 * currentFactor);
        }
        return 0;
    }

    calculateContactAngleHysteresis(staticAngle, currentDensity) {
        const currentFactor = Math.min(currentDensity / 5000, 1);
        const hysteresis = 5 + 15 * currentFactor;
        return {
            advancing: staticAngle + hysteresis * Math.PI / 360,
            receding: staticAngle - hysteresis * Math.PI / 360
        };
    }
}

window.SpreadingCoefficientModel = SpreadingCoefficientModel;
