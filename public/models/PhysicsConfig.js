class PhysicsConfig {
    constructor() {
        this.gasDensity = 0.0899;
        this.liquidDensity = 1000;
        this.surfaceTension = 0.072;
        this.gravity = 9.81;
        this.viscosity = 0.001;
        this.FARADAY = 96485;
        this.MOLAR_VOLUME = 0.0224;
        this.molarMassH2 = 0.002;
        this.molarMassO2 = 0.032;
    }

    getDeltaRho() {
        return this.liquidDensity - this.gasDensity;
    }

    static getInstance() {
        if (!PhysicsConfig.instance) {
            PhysicsConfig.instance = new PhysicsConfig();
        }
        return PhysicsConfig.instance;
    }
}

window.PhysicsConfig = PhysicsConfig;
