const assert = require('assert');
const http = require('http');

class ModularBubbleSimulationTest {
    constructor() {
        this.testResults = [];
        this.failedCases = [];
        this.baseUrl = 'http://localhost:3000';
        
        this.physics = {
            gasDensity: 0.0899,
            liquidDensity: 1000,
            surfaceTension: 0.072,
            gravity: 9.81,
            viscosity: 0.001,
            getDeltaRho: function() { return this.liquidDensity - this.gasDensity; }
        };
    }

    log(message) {
        console.log(`[TEST] ${message}`);
    }

    async httpRequest(path, method = 'GET', data = null) {
        return new Promise((resolve, reject) => {
            const options = {
                hostname: 'localhost',
                port: 3000,
                path: path,
                method: method,
                headers: {
                    'Content-Type': 'application/json'
                }
            };

            const req = http.request(options, (res) => {
                let body = '';
                res.on('data', (chunk) => body += chunk);
                res.on('end', () => {
                    try {
                        resolve(JSON.parse(body));
                    } catch (e) {
                        resolve(body);
                    }
                });
            });

            req.on('error', reject);
            if (data) req.write(JSON.stringify(data));
            req.end();
        });
    }

    addResult(testName, passed, assertion, actual = null, expected = null) {
        this.testResults.push({ testName, passed, assertion, actual, expected });
        if (!passed) {
            this.failedCases.push({ testName, assertion, actual, expected });
        }
        const status = passed ? '✓ PASS' : '✗ FAIL';
        console.log(`  ${status}: ${assertion}`);
        if (!passed && actual !== null) {
            console.log(`       Expected: ${expected}`);
            console.log(`       Actual:   ${actual}`);
        }
    }

    calculateSpreadingCoefficient(contactAngle) {
        const gamma_LV = this.physics.surfaceTension;
        const gamma_SV = 0.45;
        const gamma_SL = gamma_SV - gamma_LV * Math.cos(contactAngle);
        return gamma_SV - gamma_SL - gamma_LV;
    }

    getWettabilityState(contactAngle) {
        const spreadingCoeff = this.calculateSpreadingCoefficient(contactAngle);
        const angleDeg = contactAngle * 180 / Math.PI;

        if (spreadingCoeff > 0 || angleDeg < 10) {
            return { state: 'superhydrophilic', filmForming: true, porous: false };
        } else if (angleDeg < 30) {
            return { state: 'hydrophilic', filmForming: false, porous: true };
        } else {
            return { state: 'moderate', filmForming: false, porous: false };
        }
    }

    calculatePinningForce(radius, localCurrentDensity, contactAngle) {
        const basePinningStrength = 1e-6;
        const currentRatio = localCurrentDensity / 1000;
        const pinningExponent = 0.3;
        const currentFactor = Math.pow(currentRatio, pinningExponent);
        const contactLineLength = 2 * Math.PI * radius * Math.sin(Math.max(contactAngle, 0.01));
        const roughnessFactor = 1 + 0.5 * Math.min(localCurrentDensity / 5000, 1);
        
        return basePinningStrength * currentFactor * contactLineLength * roughnessFactor;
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

    async testSpreadingCoefficientModel() {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║ 测试1: 铺展系数与接触角关联模型验证                        ║');
        console.log('╚══════════════════════════════════════════════════════════════╝\n');

        const testAngles = [0, 5, 10, 30, 60, 90, 120];
        
        console.log('接触角 - 铺展系数 - 润湿状态:\n');
        
        let filmFormingAtLowAngle = false;
        let positiveSpreadingAtZero = false;
        
        for (const angleDeg of testAngles) {
            const angleRad = angleDeg * Math.PI / 180;
            const coeff = this.calculateSpreadingCoefficient(angleRad);
            const state = this.getWettabilityState(angleRad);
            
            console.log(`  θ = ${angleDeg.toString().padStart(3)}°  →  S = ${coeff.toFixed(4)}  →  ${state.state}`);
            
            if (angleDeg === 0 && coeff > 0) {
                positiveSpreadingAtZero = true;
            }
            if (angleDeg <= 10 && state.filmForming) {
                filmFormingAtLowAngle = true;
            }
        }

        this.addResult(
            '铺展系数-0°为正',
            positiveSpreadingAtZero,
            '0°接触角时铺展系数为正(气膜形成条件)',
            positiveSpreadingAtZero ? 'S > 0' : 'S <= 0',
            'S > 0'
        );

        this.addResult(
            '低接触角气膜形成',
            filmFormingAtLowAngle,
            '接触角 <= 10°时触发气膜形成模式',
            filmFormingAtLowAngle ? '气膜模式' : '非气膜模式',
            '气膜模式'
        );

        const coeff10 = this.calculateSpreadingCoefficient(10 * Math.PI / 180);
        const coeff90 = this.calculateSpreadingCoefficient(90 * Math.PI / 180);
        
        this.addResult(
            '铺展系数单调性',
            coeff10 > coeff90,
            '铺展系数随接触角增大而减小',
            `S(10°)=${coeff10.toFixed(3)}, S(90°)=${coeff90.toFixed(3)}`,
            'S(10°) > S(90°)'
        );

        return {
            passed: positiveSpreadingAtZero && filmFormingAtLowAngle && coeff10 > coeff90
        };
    }

    async testPinningForceCurrentDependence() {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║ 测试2: 三相线钉扎力随电流密度动态调整验证                   ║');
        console.log('╚══════════════════════════════════════════════════════════════╝\n');

        const testCurrents = [100, 500, 1000, 2000, 5000];
        const testRadius = 10;
        const contactAngle = Math.PI / 6;
        
        console.log('电流密度 - 钉扎力 - 钉扎因子:\n');
        
        const pinningForces = [];
        
        for (const current of testCurrents) {
            const force = this.calculatePinningForce(testRadius, current, contactAngle);
            const currentRatio = current / 1000;
            const pinningFactor = Math.pow(currentRatio, 0.3);
            pinningForces.push({ current, force, pinningFactor });
            
            console.log(`  J = ${current.toString().padStart(4)} A/m²  →  F_pin = ${force.toExponential(3)} N  →  K = ${pinningFactor.toFixed(3)}`);
        }

        let isMonotonicIncreasing = true;
        for (let i = 1; i < pinningForces.length; i++) {
            if (pinningForces[i].force <= pinningForces[i-1].force) {
                isMonotonicIncreasing = false;
                break;
            }
        }

        this.addResult(
            '钉扎力单调递增',
            isMonotonicIncreasing,
            '钉扎力随电流密度增加而单调递增',
            isMonotonicIncreasing ? '单调递增' : '非单调',
            '单调递增'
        );

        const forceRatio = pinningForces[pinningForces.length-1].force / pinningForces[2].force;
        const expectedRatio = Math.pow(5, 0.3) * 1.5;
        
        this.addResult(
            '钉扎力幂律关系',
            forceRatio > Math.pow(5, 0.3),
            `5000A/m²钉扎力 > 1000A/m²的 ${Math.pow(5, 0.3).toFixed(2)} 倍`,
            `${forceRatio.toFixed(2)} 倍`,
            `> ${Math.pow(5, 0.3).toFixed(2)} 倍`
        );

        const force5000 = pinningForces[pinningForces.length-1].force;
        const force100 = pinningForces[0].force;
        
        this.addResult(
            '钉扎力显著增强',
            force5000 > force100 * 1.5,
            '高电流(5000)钉扎力比低电流(100)增强50%以上',
            `${(force5000/force100*100-100).toFixed(0)}% 增强`,
            '> 50% 增强'
        );

        return {
            passed: isMonotonicIncreasing && force5000 > force100 * 1.5
        };
    }

    async testDetachmentRadiusModel() {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║ 测试3: 脱离半径复合模型验证                                 ║');
        console.log('╚══════════════════════════════════════════════════════════════╝\n');

        const testCurrents = [100, 1000, 3000, 5000];
        const testAngles = [10, 30, 60, 90];
        
        console.log('脱离半径随电流和接触角变化:\n');
        
        const results = {};
        
        for (const angleDeg of testAngles) {
            const angleRad = angleDeg * Math.PI / 180;
            results[angleDeg] = [];
            
            process.stdout.write(`  θ=${angleDeg}°: `);
            for (const current of testCurrents) {
                const r = this.calculateDetachmentRadius(current, angleRad);
                results[angleDeg].push({ current, radius: r });
                process.stdout.write(`J=${current}→${r.toFixed(1)}px  `);
            }
            console.log('');
        }

        let highCurrentSmallerRadius = true;
        for (const angleDeg of testAngles) {
            const data = results[angleDeg];
            if (data[0].radius <= data[data.length-1].radius) {
                highCurrentSmallerRadius = false;
                break;
            }
        }

        this.addResult(
            '高电流脱离半径更小',
            highCurrentSmallerRadius,
            '所有接触角下，5000A/m²脱离半径 < 100A/m²脱离半径',
            highCurrentSmallerRadius ? '符合' : '不符合',
            '符合'
        );

        const hydrophilicR = this.calculateDetachmentRadius(1000, 10 * Math.PI / 180);
        const hydrophobicR = this.calculateDetachmentRadius(1000, 90 * Math.PI / 180);
        
        this.addResult(
            '亲水侧脱离半径更小',
            hydrophilicR < hydrophobicR * 0.85,
            '10°接触角脱离半径 < 90°接触角的85%',
            `${(hydrophilicR/hydrophobicR*100).toFixed(1)}%`,
            '< 85%'
        );

        const r1000 = this.calculateDetachmentRadius(1000, Math.PI/6);
        const r5000 = this.calculateDetachmentRadius(5000, Math.PI/6);
        const reductionPercent = (1 - r5000/r1000) * 100;
        
        this.addResult(
            '高电流脱离半径减小',
            reductionPercent > 15,
            '电流从1000→5000，脱离半径减小 > 15%',
            `减小 ${reductionPercent.toFixed(1)}%`,
            '减小 > 15%'
        );

        return {
            passed: highCurrentSmallerRadius && hydrophilicR < hydrophobicR * 0.85
        };
    }

    async testModularArchitecture() {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║ 测试4: 模块化架构完整性验证                                 ║');
        console.log('╚══════════════════════════════════════════════════════════════╝\n');

        const requiredModules = [
            'PhysicsConfig',
            'SpreadingCoefficientModel',
            'NucleationDynamics',
            'GrowthDynamics',
            'DetachmentDynamics'
        ];

        console.log('检查模块划分:\n');
        
        const moduleFiles = [
            'public/models/PhysicsConfig.js',
            'public/models/SpreadingCoefficientModel.js',
            'public/models/NucleationDynamics.js',
            'public/models/GrowthDynamics.js',
            'public/models/DetachmentDynamics.js'
        ];

        const fs = require('fs');
        let allModulesExist = true;
        
        for (const file of moduleFiles) {
            const exists = fs.existsSync(file);
            this.addResult(
                `模块-${file.split('/').pop()}`,
                exists,
                `模块文件存在: ${file}`,
                exists ? '存在' : '缺失',
                '存在'
            );
            if (!exists) allModulesExist = false;
        }

        const nucleationMethods = ['calculateNucleationRate', 'nucleateBubble', 'nucleateBubbleCluster', 'nucleateGasFilm'];
        const growthMethods = ['calculateGrowthRate', 'growBubble', 'getGrowthStatistics'];
        const detachmentMethods = ['calculatePinningForce', 'calculateForceBalance', 'shouldDetach', 'calculateDetachmentRadius'];

        console.log('\n检查模块公共接口:\n');

        const nucleationCode = fs.readFileSync('public/models/NucleationDynamics.js', 'utf8');
        const growthCode = fs.readFileSync('public/models/GrowthDynamics.js', 'utf8');
        const detachmentCode = fs.readFileSync('public/models/DetachmentDynamics.js', 'utf8');

        for (const method of nucleationMethods) {
            const hasMethod = nucleationCode.includes(method);
            this.addResult(
                `成核模块-${method}`,
                hasMethod,
                `NucleationDynamics.${method}() 存在`,
                hasMethod ? '存在' : '缺失',
                '存在'
            );
        }

        for (const method of growthMethods) {
            const hasMethod = growthCode.includes(method);
            this.addResult(
                `生长模块-${method}`,
                hasMethod,
                `GrowthDynamics.${method}() 存在`,
                hasMethod ? '存在' : '缺失',
                '存在'
            );
        }

        for (const method of detachmentMethods) {
            const hasMethod = detachmentCode.includes(method);
            this.addResult(
                `脱离模块-${method}`,
                hasMethod,
                `DetachmentDynamics.${method}() 存在`,
                hasMethod ? '存在' : '缺失',
                '存在'
            );
        }

        return { passed: allModulesExist };
    }

    async testBackendDataIntegration() {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║ 测试5: 后端数据完整性验证                                   ║');
        console.log('╚══════════════════════════════════════════════════════════════╝\n');

        let paramId = null;
        try {
            const paramResponse = await this.httpRequest('/api/parameters', 'POST', {
                currentDensity: 2000,
                flowRate: 0.2,
                contactAngle: 30,
                nucleationRate: 1.0
            });
            paramId = paramResponse.id;
            this.addResult('参数保存API', true, `成功保存参数并返回ID: ${paramId}`);
        } catch (e) {
            this.addResult('参数保存API', false, '参数保存API调用成功', e.message, '200 OK');
            return { passed: false };
        }

        const testSnapshotData = {
            parameterId: paramId,
            bubbleCount: 42,
            coverageRate: 0.35,
            anodeCoverage: 0.32,
            cathodeCoverage: 0.38,
            pressureDrop: 125.5,
            voidFraction: 0.12,
            detachmentRadius: 12.5,
            spreadingCoefficient: -0.025,
            meanRadius: 8.2,
            medianRadius: 7.8,
            stdDevRadius: 2.1,
            pinningForce: 1.5e-6,
            sizeDistribution: { totalDetached: 20, totalAttached: 22, filmCount: 0, porousCount: 0 },
            spatialStatistics: { anode: { count: 21 }, cathode: { count: 21 } },
            growthStatistics: { meanGrowthRate: 1.5 },
            bubbleData: [{ x: 100, y: 200, radius: 5, pinningForce: 1e-6 }]
        };

        let snapshotId = null;
        try {
            const snapshotResponse = await this.httpRequest('/api/snapshots', 'POST', testSnapshotData);
            snapshotId = snapshotResponse.id;
            this.addResult('快照保存API', true, `成功保存快照并返回ID: ${snapshotId}`);
        } catch (e) {
            this.addResult('快照保存API', false, '快照保存API调用成功', e.message, '200 OK');
            return { passed: false };
        }

        let retrievedSnapshot = null;
        try {
            retrievedSnapshot = await this.httpRequest(`/api/snapshots/${snapshotId}`, 'GET');
            this.addResult('快照查询API', true, `成功查询快照ID: ${snapshotId}`);
        } catch (e) {
            this.addResult('快照查询API', false, '快照查询API调用成功', e.message, '200 OK');
            return { passed: false };
        }

        const newPhysicsFields = [
            { field: 'detachmentRadius', desc: '脱离半径' },
            { field: 'spreadingCoefficient', desc: '铺展系数' },
            { field: 'meanRadius', desc: '平均半径' },
            { field: 'stdDevRadius', desc: '半径标准差' }
        ];

        console.log('\n验证新增物理量存储:\n');
        
        let allNewFieldsPresent = true;
        for (const fieldInfo of newPhysicsFields) {
            const value = retrievedSnapshot[fieldInfo.field];
            const hasField = value !== undefined && value !== null;
            this.addResult(
                `字段-${fieldInfo.field}`,
                hasField,
                `快照包含${fieldInfo.desc}字段`,
                hasField ? `值=${value}` : '缺失',
                '存在'
            );
            if (!hasField) allNewFieldsPresent = false;
        }

        if (retrievedSnapshot.sizeDistribution) {
            const hasFilmCount = retrievedSnapshot.sizeDistribution.filmCount !== undefined;
            const hasPorousCount = retrievedSnapshot.sizeDistribution.porousCount !== undefined;
            
            this.addResult(
                '尺寸分布-形态分类',
                hasFilmCount && hasPorousCount,
                '尺寸分布包含气膜/多孔气泡计数',
                hasFilmCount && hasPorousCount ? '完整' : '不完整',
                '完整'
            );
        }

        try {
            await this.httpRequest(`/api/snapshots/${snapshotId}`, 'DELETE');
            this.addResult('快照删除API', true, `成功删除快照ID: ${snapshotId}`);
        } catch (e) {
            this.addResult('快照删除API', false, '快照删除API调用成功', e.message, '200 OK');
        }

        return { passed: allNewFieldsPresent };
    }

    async runAllTests() {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║          模块化气泡动力学模型验证测试套件                    ║');
        console.log('╚══════════════════════════════════════════════════════════════╝');
        console.log(`测试时间: ${new Date().toLocaleString()}`);
        console.log(`测试目标: 验证三相线钉扎力动态调整、铺展系数模型、模块化架构`);

        const results = {};

        try {
            results.test1 = await this.testSpreadingCoefficientModel();
        } catch (e) {
            console.log('  ✗ ERROR:', e.message);
            results.test1 = { passed: false, error: e.message };
        }

        try {
            results.test2 = await this.testPinningForceCurrentDependence();
        } catch (e) {
            console.log('  ✗ ERROR:', e.message);
            results.test2 = { passed: false, error: e.message };
        }

        try {
            results.test3 = await this.testDetachmentRadiusModel();
        } catch (e) {
            console.log('  ✗ ERROR:', e.message);
            results.test3 = { passed: false, error: e.message };
        }

        try {
            results.test4 = await this.testModularArchitecture();
        } catch (e) {
            console.log('  ✗ ERROR:', e.message);
            results.test4 = { passed: false, error: e.message };
        }

        try {
            results.test5 = await this.testBackendDataIntegration();
        } catch (e) {
            console.log('  ✗ ERROR:', e.message);
            results.test5 = { passed: false, error: e.message };
        }

        this.printSummary(results);
        return results;
    }

    printSummary(results) {
        console.log('\n\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║                        测 试 结 果 汇 总                       ║');
        console.log('╚══════════════════════════════════════════════════════════════╝\n');

        const totalTests = this.testResults.length;
        const passedTests = this.testResults.filter(r => r.passed).length;
        const failedTests = totalTests - passedTests;

        console.log(`总测试项: ${totalTests}`);
        console.log(`通过: ${passedTests}  ✓`);
        console.log(`失败: ${failedTests}  ✗`);
        console.log(`通过率: ${((passedTests / totalTests) * 100).toFixed(1)}%\n`);

        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('测试1: 铺展系数与接触角关联模型');
        console.log('  断言: 低接触角铺展系数为正，触发气膜形成');
        console.log(`  结果: ${results.test1?.passed ? '✓ 验证通过' : '✗ 验证失败'}`);

        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('测试2: 三相线钉扎力电流依赖');
        console.log('  断言: 钉扎力随电流密度幂律增长(F_pin ∝ J^0.3)');
        console.log(`  结果: ${results.test2?.passed ? '✓ 验证通过' : '✗ 验证失败'}`);

        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('测试3: 脱离半径复合模型');
        console.log('  断言: 高电流/亲水侧脱离半径显著减小');
        console.log(`  结果: ${results.test3?.passed ? '✓ 验证通过' : '✗ 验证失败'}`);

        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('测试4: 模块化架构完整性');
        console.log('  断言: 成核/生长/脱离分离为独立模块');
        console.log(`  结果: ${results.test4?.passed ? '✓ 验证通过' : '✗ 验证失败'}`);

        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('测试5: 后端数据完整性');
        console.log('  断言: 快照包含钉扎力/铺展系数等新物理量');
        console.log(`  结果: ${results.test5?.passed ? '✓ 验证通过' : '✗ 验证失败'}`);

        if (this.failedCases.length > 0) {
            console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
            console.log('失败用例明细:');
            this.failedCases.forEach((f, i) => {
                console.log(`\n  ${i + 1}. ${f.testName}`);
                console.log(`     断言: ${f.assertion}`);
                if (f.expected !== null) {
                    console.log(`     期望: ${f.expected}`);
                    console.log(`     实际: ${f.actual}`);
                }
            });
        }

        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log(`\n测试完成时间: ${new Date().toLocaleString()}\n`);
    }
}

if (require.main === module) {
    const test = new ModularBubbleSimulationTest();
    test.runAllTests().then(() => {
        process.exit(test.failedCases.length > 0 ? 1 : 0);
    }).catch(e => {
        console.error('测试执行失败:', e);
        process.exit(1);
    });
}

module.exports = ModularBubbleSimulationTest;
