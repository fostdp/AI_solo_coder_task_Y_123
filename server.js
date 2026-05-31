const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database('./electrolysis.db', (err) => {
  if (err) {
    console.error('数据库连接失败:', err.message);
  } else {
    console.log('已连接到SQLite数据库');
    initDatabase();
  }
});

function initDatabase() {
  db.run(`CREATE TABLE IF NOT EXISTS parameters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    current_density REAL NOT NULL,
    flow_rate REAL NOT NULL,
    contact_angle REAL,
    nucleation_rate REAL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS bubble_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parameter_id INTEGER,
    bubble_count INTEGER NOT NULL,
    coverage_rate REAL NOT NULL,
    anode_coverage REAL,
    cathode_coverage REAL,
    pressure_drop REAL NOT NULL,
    void_fraction REAL,
    detachment_radius REAL,
    spreading_coefficient REAL,
    mean_radius REAL,
    median_radius REAL,
    std_dev_radius REAL,
    size_distribution TEXT,
    spatial_statistics TEXT,
    growth_statistics TEXT,
    bubble_data TEXT NOT NULL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (parameter_id) REFERENCES parameters(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS time_series (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parameter_id INTEGER,
    elapsed_time REAL NOT NULL,
    anode_coverage REAL NOT NULL,
    cathode_coverage REAL NOT NULL,
    avg_coverage REAL NOT NULL,
    pressure_drop REAL NOT NULL,
    bubble_count INTEGER NOT NULL,
    detached_count INTEGER NOT NULL,
    film_count INTEGER NOT NULL,
    mean_radius REAL,
    void_fraction REAL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (parameter_id) REFERENCES parameters(id)
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_time_series_parameter ON time_series(parameter_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_time_series_timestamp ON time_series(timestamp)`);

  console.log('数据库表初始化完成');
}

app.post('/api/parameters', (req, res) => {
  const { currentDensity, flowRate, contactAngle, nucleationRate } = req.body;
  const sql = 'INSERT INTO parameters (current_density, flow_rate, contact_angle, nucleation_rate) VALUES (?, ?, ?, ?)';
  
  db.run(sql, [currentDensity, flowRate, contactAngle, nucleationRate], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ id: this.lastID, currentDensity, flowRate, contactAngle, nucleationRate });
  });
});

app.get('/api/parameters', (req, res) => {
  const sql = 'SELECT * FROM parameters ORDER BY timestamp DESC LIMIT 50';
  
  db.all(sql, [], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows.map(row => ({
      id: row.id,
      currentDensity: row.current_density,
      flowRate: row.flow_rate,
      timestamp: row.timestamp
    })));
  });
});

app.post('/api/snapshots', (req, res) => {
  const {
    parameterId, bubbleCount, coverageRate, anodeCoverage, cathodeCoverage,
    pressureDrop, voidFraction, detachmentRadius, spreadingCoefficient,
    meanRadius, medianRadius, stdDevRadius,
    sizeDistribution, spatialStatistics, growthStatistics, bubbleData
  } = req.body;
  
  const sql = `INSERT INTO bubble_snapshots 
    (parameter_id, bubble_count, coverage_rate, anode_coverage, cathode_coverage,
     pressure_drop, void_fraction, detachment_radius, spreading_coefficient,
     mean_radius, median_radius, std_dev_radius,
     size_distribution, spatial_statistics, growth_statistics, bubble_data) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  
  db.run(sql, [
    parameterId, bubbleCount, coverageRate, anodeCoverage, cathodeCoverage,
    pressureDrop, voidFraction, detachmentRadius, spreadingCoefficient,
    meanRadius, medianRadius, stdDevRadius,
    JSON.stringify(sizeDistribution), JSON.stringify(spatialStatistics), 
    JSON.stringify(growthStatistics), JSON.stringify(bubbleData)
  ], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ id: this.lastID, message: '快照保存成功' });
  });
});

app.get('/api/snapshots', (req, res) => {
  const sql = `SELECT bs.*, p.current_density, p.flow_rate, p.contact_angle, p.nucleation_rate
               FROM bubble_snapshots bs 
               LEFT JOIN parameters p ON bs.parameter_id = p.id 
               ORDER BY bs.timestamp DESC LIMIT 20`;
  
  db.all(sql, [], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows.map(row => ({
      id: row.id,
      parameterId: row.parameter_id,
      bubbleCount: row.bubble_count,
      coverageRate: row.coverage_rate,
      anodeCoverage: row.anode_coverage,
      cathodeCoverage: row.cathode_coverage,
      pressureDrop: row.pressure_drop,
      voidFraction: row.void_fraction,
      detachmentRadius: row.detachment_radius,
      spreadingCoefficient: row.spreading_coefficient,
      meanRadius: row.mean_radius,
      medianRadius: row.median_radius,
      stdDevRadius: row.std_dev_radius,
      sizeDistribution: row.size_distribution ? JSON.parse(row.size_distribution) : null,
      spatialStatistics: row.spatial_statistics ? JSON.parse(row.spatial_statistics) : null,
      growthStatistics: row.growth_statistics ? JSON.parse(row.growth_statistics) : null,
      bubbleData: JSON.parse(row.bubble_data),
      currentDensity: row.current_density,
      flowRate: row.flow_rate,
      contactAngle: row.contact_angle,
      nucleationRate: row.nucleation_rate,
      timestamp: row.timestamp
    })));
  });
});

app.get('/api/snapshots/:id', (req, res) => {
  const sql = `SELECT bs.*, p.current_density, p.flow_rate, p.contact_angle, p.nucleation_rate
               FROM bubble_snapshots bs 
               LEFT JOIN parameters p ON bs.parameter_id = p.id 
               WHERE bs.id = ?`;
  
  db.get(sql, [req.params.id], (err, row) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    if (!row) {
      res.status(404).json({ error: '快照未找到' });
      return;
    }
    res.json({
      id: row.id,
      parameterId: row.parameter_id,
      bubbleCount: row.bubble_count,
      coverageRate: row.coverage_rate,
      anodeCoverage: row.anode_coverage,
      cathodeCoverage: row.cathode_coverage,
      pressureDrop: row.pressure_drop,
      voidFraction: row.void_fraction,
      detachmentRadius: row.detachment_radius,
      spreadingCoefficient: row.spreading_coefficient,
      meanRadius: row.mean_radius,
      medianRadius: row.median_radius,
      stdDevRadius: row.std_dev_radius,
      sizeDistribution: row.size_distribution ? JSON.parse(row.size_distribution) : null,
      spatialStatistics: row.spatial_statistics ? JSON.parse(row.spatial_statistics) : null,
      growthStatistics: row.growth_statistics ? JSON.parse(row.growth_statistics) : null,
      bubbleData: JSON.parse(row.bubble_data),
      currentDensity: row.current_density,
      flowRate: row.flow_rate,
      contactAngle: row.contact_angle,
      nucleationRate: row.nucleation_rate,
      timestamp: row.timestamp
    });
  });
});

app.delete('/api/snapshots/:id', (req, res) => {
  const sql = 'DELETE FROM bubble_snapshots WHERE id = ?';
  
  db.run(sql, [req.params.id], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: '快照删除成功' });
  });
});

app.post('/api/timeseries', (req, res) => {
  const {
    parameterId, elapsedTime, anodeCoverage, cathodeCoverage, avgCoverage,
    pressureDrop, bubbleCount, detachedCount, filmCount, meanRadius, voidFraction
  } = req.body;
  
  const sql = `INSERT INTO time_series 
    (parameter_id, elapsed_time, anode_coverage, cathode_coverage, avg_coverage,
     pressure_drop, bubble_count, detached_count, film_count, mean_radius, void_fraction) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  
  db.run(sql, [
    parameterId, elapsedTime, anodeCoverage, cathodeCoverage, avgCoverage,
    pressureDrop, bubbleCount, detachedCount, filmCount, meanRadius, voidFraction
  ], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ id: this.lastID, message: '时间序列数据点保存成功' });
  });
});

app.post('/api/timeseries/batch', (req, res) => {
  const { parameterId, dataPoints } = req.body;
  
  if (!dataPoints || !Array.isArray(dataPoints)) {
    return res.status(400).json({ error: 'dataPoints必须是数组' });
  }
  
  const placeholders = dataPoints.map(() => 
    '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).join(', ');
  
  const values = [];
  dataPoints.forEach(dp => {
    values.push(
      parameterId, dp.elapsedTime, dp.anodeCoverage, dp.cathodeCoverage, dp.avgCoverage,
      dp.pressureDrop, dp.bubbleCount, dp.detachedCount, dp.filmCount, dp.meanRadius, dp.voidFraction
    );
  });
  
  const sql = `INSERT INTO time_series 
    (parameter_id, elapsed_time, anode_coverage, cathode_coverage, avg_coverage,
     pressure_drop, bubble_count, detached_count, film_count, mean_radius, void_fraction) 
    VALUES ${placeholders}`;
  
  db.run(sql, values, function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ count: dataPoints.length, message: `批量保存${dataPoints.length}个时间序列点成功` });
  });
});

app.get('/api/timeseries/:parameterId', (req, res) => {
  const { limit = 1000 } = req.query;
  const sql = `SELECT * FROM time_series 
               WHERE parameter_id = ? 
               ORDER BY elapsed_time ASC 
               LIMIT ?`;
  
  db.all(sql, [req.params.parameterId, parseInt(limit)], (err, rows) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(rows.map(row => ({
      id: row.id,
      elapsedTime: row.elapsed_time,
      anodeCoverage: row.anode_coverage,
      cathodeCoverage: row.cathode_coverage,
      avgCoverage: row.avg_coverage,
      pressureDrop: row.pressure_drop,
      bubbleCount: row.bubble_count,
      detachedCount: row.detached_count,
      filmCount: row.film_count,
      meanRadius: row.mean_radius,
      voidFraction: row.void_fraction,
      timestamp: row.timestamp
    })));
  });
});

app.get('/api/timeseries/stats/:parameterId', (req, res) => {
  const sql = `SELECT 
    COUNT(*) as data_points,
    MIN(elapsed_time) as start_time,
    MAX(elapsed_time) as end_time,
    AVG(avg_coverage) as avg_coverage_mean,
    MAX(avg_coverage) as max_coverage,
    AVG(pressure_drop) as avg_pressure_drop,
    MAX(pressure_drop) as max_pressure_drop,
    AVG(bubble_count) as avg_bubble_count,
    MAX(bubble_count) as max_bubble_count
    FROM time_series WHERE parameter_id = ?`;
  
  db.get(sql, [req.params.parameterId], (err, row) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({
      dataPoints: row.data_points,
      startTime: row.start_time,
      endTime: row.end_time,
      avgCoverageMean: row.avg_coverage_mean,
      maxCoverage: row.max_coverage,
      avgPressureDrop: row.avg_pressure_drop,
      maxPressureDrop: row.max_pressure_drop,
      avgBubbleCount: row.avg_bubble_count,
      maxBubbleCount: row.max_bubble_count
    });
  });
});

app.delete('/api/timeseries/:parameterId', (req, res) => {
  const sql = 'DELETE FROM time_series WHERE parameter_id = ?';
  
  db.run(sql, [req.params.parameterId], function(err) {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: `删除${this.changes}条时间序列数据成功` });
  });
});

app.listen(PORT, () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
});
