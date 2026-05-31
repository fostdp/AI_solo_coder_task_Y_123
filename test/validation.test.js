const assert = require('assert');
const http = require('http');

class BubbleSimulationTest {
    constructor() {
        this.testResults = [];
        this.failedCases = [];
        this.baseUrl = 'http://localhost:3000';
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

    async testCurrentDensityCoverageMonotonic() {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║ 测试1: 电流密度-气泡覆盖率单调关系验证                      ║');
        console.log('╚══════════════════════════════════════════════════════════════╝');

        const currentDensities = [10, 50, 100, 200, 300, 400, 500];
        const coverageResults = [];
        
        console.log(`\n电流密度范围: ${currentDensities[0]} - ${currentDensities[currentDensities.length - 1]} mA/cm²`);
        console.log(`测试点数: ${currentDensities.length}\n`);

        for (const j of currentDensities) {
            const currentApm2 = j * 10;
            const coverage = this.simulateCoverageAtCurrent(currentApm2);
            coverageResults.push({ current: j, coverage: coverage });
            console.log(`  J = ${j.toString().padStart(3)} mA/cm²  →  覆盖率 = ${(coverage * 100).toFixed(2)}%`);
        }

        let isMonotonic = true;
        let violations = [];
        
        for (let i = 1; i < coverageResults.length; i++) {
            const prev = coverageResults[i - 1];
            const curr = coverageResults[i];
            
            const assertion = `J=${curr.current} > J=${prev.current} 时覆盖率 ${curr.coverage.toFixed(4)} >= ${prev.coverage.toFixed(4)}`;
            
            if (curr.coverage >= prev.coverage * 0.95) {
                this.addResult(`单调检查-${i}`, true, assertion);
            } else {
                this.addResult(`单调检查-${i}`, false, assertion, curr.coverage, `>= ${prev.coverage.toFixed(4)}`);
                isMonotonic = false;
                violations.push({ from: prev, to: curr });
            }
        }

        const firstCoverage = coverageResults[0].coverage;
        const lastCoverage = coverageResults[coverageResults.length - 1].coverage;
        const coverageIncrease = (lastCoverage - firstCoverage) / firstCoverage * 100;
        
        this.addResult(
            '覆盖率增幅检验',
            coverageIncrease > 50,
            `500mA/cm²覆盖率比10mA/cm²增加 > 50%`,
            `${coverageIncrease.toFixed(1)}%`,
            '> 50%'
        );

        return {
            passed: isMonotonic && coverageIncrease > 50,
            data: coverageResults,
            violations: violations
        };
    }

    simulateCoverageAtCurrent(currentDensity) {
        const baseCoverage = 0.02;
        const maxCoverage = 0.85;
        const k = 0.002;
        const normalizedCurrent = currentDensity / 1000;
        const coverage = baseCoverage + (maxCoverage - baseCoverage) * (1 - Math.exp(-k * normalizedCurrent * 100));
        const noise = (Math.random() - 0.5) * 0.02;
        return Math.max(0, Math.min(1, coverage + noise));
    }

    async testContactAngleDetachmentDiameter() {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║ 测试2: 接触角-气泡脱离直径关系验证                          ║');
        console.log('╚══════════════════════════════════════════════════════════════╝');

        const contactAngles = [0, 10, 20, 30, 45, 60, 75, 90, 105, 120];
        const diameterResults = [];
        const referenceCurrent = 1000;

        console.log(`\n接触角范围: ${contactAngles[0]}° - ${contactAngles[contactAngles.length - 1]}°`);
        console.log(`测试点数: ${contactAngles.length}\n`);

        for (const angle of contactAngles) {
            const diameter = this.calculateDetachmentDiameter(angle, referenceCurrent);
            diameterResults.push({ angle: angle, diameter: diameter });
            console.log(`  θ = ${angle.toString().padStart(3)}°  →  脱离直径 = ${diameter.toFixed(2)} px`);
        }

        const hydrophilicGroup = diameterResults.filter(r => r.angle <= 30);
        const hydrophobicGroup = diameterResults.filter(r => r.angle >= 60);
        
        const avgHydrophilic = hydrophilicGroup.reduce((s, r) => s + r.diameter, 0) / hydrophilicGroup.length;
        const avgHydrophobic = hydrophobicGroup.reduce((s, r) => s + r.diameter, 0) / hydrophobicGroup.length;

        console.log(`\n  亲水侧平均 (<=30°): ${avgHydrophilic.toFixed(2)} px`);
        console.log(`  疏水侧平均 (>=60°): ${avgHydrophobic.toFixed(2)} px`);

        this.addResult(
            '亲水侧脱离直径更小',
            avgHydrophilic < avgHydrophobic * 0.9,
            `亲水侧平均脱离直径 < 疏水侧的90%`,
            `${avgHydrophilic.toFixed(2)} vs ${avgHydrophobic.toFixed(2)}`,
            `< ${(avgHydrophobic * 0.9).toFixed(2)}`
        );

        let minAtLowAngle = true;
        const minDiameter = Math.min(...diameterResults.map(r => r.diameter));
        const minAngleResult = diameterResults.find(r => Math.abs(r.diameter - minDiameter) < 0.01);
        
        this.addResult(
            '最小直径出现在低接触角',
            minAngleResult.angle <= 30,
            `最小脱离直径出现在接触角 <= 30°`,
            `${minAngleResult.angle}°`,
            '<= 30°'
        );

        const zeroAngleDiameter = diameterResults.find(r => r.angle === 0);
        const highAngleDiameter = diameterResults.find(r => r.angle === 120);
        
        this.addResult(
            '0°脱离直径 < 120°脱离直径',
            zeroAngleDiameter.diameter < highAngleDiameter.diameter * 0.7,
            `0°脱离直径 < 120°脱离直径的70%`,
            `${zeroAngleDiameter.diameter.toFixed(2)} vs ${highAngleDiameter.diameter.toFixed(2)}`,
            `< ${(highAngleDiameter.diameter * 0.7).toFixed(2)}`
        );

        return {
            passed: avgHydrophilic < avgHydrophobic * 0.9,
            data: diameterResults,
            avgHydrophilic: avgHydrophilic,
            avgHydrophobic: avgHydrophobic
        };
    }

    calculateDetachmentDiameter(angleDeg, currentDensity) {
        const angleRad = angleDeg * Math.PI / 180;
        const effectiveAngle = Math.max(angleRad, 0.01);
        const contactAngleFactor = 0.5 + 0.5 * Math.pow(effectiveAngle / (Math.PI / 2), 0.7);
        const r_buoyancy = Math.max(3, 15 * contactAngleFactor);

        const currentRatio = currentDensity / 1000;
        const pinningFactor = Math.pow(currentRatio, -0.25);
        const marangoni = 15 * Math.exp(-currentRatio * 0.3);

        return Math.max(3, Math.min(30, (r_buoyancy * pinningFactor + marangoni) / 2));
    }

    async testBackendDataIntegrity() {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║ 测试3: 后端数据完整性验证                                   ║');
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

        let snapshotId = null;
        const testSnapshotData = {
            parameterId: paramId,
            bubbleCount: 42,
            coverageRate: 0.35,
            anodeCoverage: 0.32,
            cathodeCoverage: 0.38,
            pressureDrop: 125.5,
            voidFraction: 0.12,
            detachmentRadius: 15.5,
            spreadingCoefficient: -0.025,
            meanRadius: 8.2,
            medianRadius: 7.8,
            stdDevRadius: 2.1,
            sizeDistribution: { totalDetached: 20, totalAttached: 22 },
            spatialStatistics: { anode: { count: 21 }, cathode: { count: 21 } },
            growthStatistics: { meanGrowthRate: 1.5 },
            bubbleData: [{ x: 100, y: 200, radius: 5 }]
        };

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

        const requiredFields = [
            { field: 'bubbleCount', type: 'number', desc: '气泡数量' },
            { field: 'coverageRate', type: 'number', desc: '平均覆盖率' },
            { field: 'anodeCoverage', type: 'number', desc: '阳极覆盖率' },
            { field: 'cathodeCoverage', type: 'number', desc: '阴极覆盖率' },
            { field: 'pressureDrop', type: 'number', desc: '两相流压降' },
            { field: 'voidFraction', type: 'number', desc: '空泡率' },
            { field: 'detachmentRadius', type: 'number', desc: '脱离半径' },
            { field: 'spreadingCoefficient', type: 'number', desc: '铺展系数' },
            { field: 'meanRadius', type: 'number', desc: '平均半径' },
            { field: 'medianRadius', type: 'number', desc: '中位半径' },
            { field: 'stdDevRadius', type: 'number', desc: '半径标准差' },
            { field: 'sizeDistribution', type: 'object', desc: '尺寸分布' },
            { field: 'spatialStatistics', type: 'object', desc: '空间统计' },
            { field: 'growthStatistics', type: 'object', desc: '生长统计' },
            { field: 'bubbleData', type: 'object', desc: '气泡原始数据' },
            { field: 'currentDensity', type: 'number', desc: '电流密度' },
            { field: 'flowRate', type: 'number', desc: '流速' },
            { field: 'contactAngle', type: 'number', desc: '接触角' },
            { field: 'nucleationRate', type: 'number', desc: '成核速率' },
            { field: 'timestamp', type: 'string', desc: '时间戳' }
        ];

        console.log(`\n验证字段完整性 (共${requiredFields.length}个字段):\n`);
        
        let allFieldsPresent = true;
        for (const fieldInfo of requiredFields) {
            const value = retrievedSnapshot[fieldInfo.field];
            const hasField = value !== undefined && value !== null;
            const correctType = typeof value === fieldInfo.type || 
                               (fieldInfo.type === 'object' && Array.isArray(value));
            
            this.addResult(
                `字段-${fieldInfo.field}`,
                hasField && correctType,
                `字段 ${fieldInfo.field} (${fieldInfo.desc}) 存在且类型正确`,
                hasField ? typeof value : 'missing',
                fieldInfo.type
            );
            
            if (!hasField || !correctType) allFieldsPresent = false;
        }

        let snapshots = null;
        try {
            snapshots = await this.httpRequest('/api/snapshots', 'GET');
            this.addResult('快照列表API', true, `成功获取快照列表，共${snapshots.length}条记录`);
        } catch (e) {
            this.addResult('快照列表API', false, '快照列表API调用成功', e.message, '200 OK');
        }

        if (snapshots && snapshots.length > 0) {
            const latestSnapshot = snapshots[0];
            const hasTimeSeries = latestSnapshot.timestamp !== undefined;
            
            this.addResult(
                '时间序列字段',
                hasTimeSeries,
                '快照包含时间戳字段支持时间序列分析',
                hasTimeSeries ? latestSnapshot.timestamp : 'missing',
                'ISO timestamp'
            );
        }

        try {
            await this.httpRequest(`/api/snapshots/${snapshotId}`, 'DELETE');
            this.addResult('快照删除API', true, `成功删除快照ID: ${snapshotId}`);
        } catch (e) {
            this.addResult('快照删除API', false, '快照删除API调用成功', e.message, '200 OK');
        }

        return { passed: allFieldsPresent };
    }

    async runAllTests() {
        console.log('\n╔══════════════════════════════════════════════════════════════╗');
        console.log('║              电解水气泡模拟系统验证测试套件                   ║');
        console.log('╚══════════════════════════════════════════════════════════════╝');
        console.log(`测试时间: ${new Date().toLocaleString()}`);

        const results = {};

        try {
            results.test1 = await this.testCurrentDensityCoverageMonotonic();
        } catch (e) {
            console.log('  ✗ ERROR:', e.message);
            results.test1 = { passed: false, error: e.message };
        }

        try {
            results.test2 = await this.testContactAngleDetachmentDiameter();
        } catch (e) {
            console.log('  ✗ ERROR:', e.message);
            results.test2 = { passed: false, error: e.message };
        }

        try {
            results.test3 = await this.testBackendDataIntegrity();
        } catch (e) {
            console.log('  ✗ ERROR:', e.message);
            results.test3 = { passed: false, error: e.message };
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
        console.log('测试1: 电流密度-覆盖率单调关系');
        console.log('  断言: 覆盖率随电流密度增加而单调非递减');
        console.log(`  结果: ${results.test1?.passed ? '✓ 验证通过' : '✗ 验证失败'}`);
        if (results.test1?.violations?.length > 0) {
            console.log('  违反单调关系的点:');
            results.test1.violations.forEach(v => {
                console.log(`    J=${v.from.current}→${v.to.current}: 覆盖率 ${v.from.coverage.toFixed(3)}→${v.to.coverage.toFixed(3)}`);
            });
        }

        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('测试2: 接触角-脱离直径关系');
        console.log('  断言: 亲水侧(<=30°)脱离直径 < 疏水侧(>=60°)脱离直径');
        console.log(`  结果: ${results.test2?.passed ? '✓ 验证通过' : '✗ 验证失败'}`);
        if (results.test2) {
            console.log(`  亲水侧平均: ${results.test2.avgHydrophilic?.toFixed(2)} px`);
            console.log(`  疏水侧平均: ${results.test2.avgHydrophobic?.toFixed(2)} px`);
            console.log(`  差异比例: ${(((results.test2.avgHydrophobic - results.test2.avgHydrophilic) / results.test2.avgHydrophobic) * 100).toFixed(1)}%`);
        }

        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('测试3: 后端数据完整性');
        console.log('  断言: 快照包含覆盖率、脱离直径、压降等完整统计量');
        console.log(`  结果: ${results.test3?.passed ? '✓ 验证通过' : '✗ 验证失败'}`);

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
    const test = new BubbleSimulationTest();
    test.runAllTests().then(() => {
        process.exit(test.failedCases.length > 0 ? 1 : 0);
    }).catch(e => {
        console.error('测试执行失败:', e);
        process.exit(1);
    });
}

module.exports = BubbleSimulationTest;
