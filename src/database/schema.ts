import * as SQLite from 'expo-sqlite';

const DB_NAME = 'fitapp.db';
const SCHEMA_VERSION = 8;

let db: SQLite.SQLiteDatabase | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!db) {
    db = await SQLite.openDatabaseAsync(DB_NAME);
    await initializeDatabase(db);
  }
  return db;
}

async function initializeDatabase(database: SQLite.SQLiteDatabase) {
  await database.execAsync(`PRAGMA journal_mode = WAL;`);
  await database.execAsync(`PRAGMA foreign_keys = ON;`);

  // Simple migration tracking
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY
    );
  `);

  const row = await database.getFirstAsync<{ version: number }>(
    'SELECT version FROM schema_version LIMIT 1'
  );
  const currentVersion = row?.version ?? 0;

  if (currentVersion < 1) {
    await applyV1(database);
  }

  if (currentVersion < 2) {
    await applyV2(database);
  }

  if (currentVersion < 3) {
    await applyV3(database);
  }

  if (currentVersion < 4) {
    await applyV4(database);
  }

  if (currentVersion < 5) {
    await applyV5(database);
  }

  if (currentVersion < 6) {
    await applyV6(database);
  }

  if (currentVersion < 7) {
    await applyV7(database);
  }

  if (currentVersion < 8) {
    await applyV8(database);
  }
}

async function applyV2(database: SQLite.SQLiteDatabase) {
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS water_intake (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_date TEXT NOT NULL,
      glasses    INTEGER NOT NULL DEFAULT 0
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_water_date ON water_intake(entry_date);

    INSERT OR REPLACE INTO schema_version (version) VALUES (${SCHEMA_VERSION});
  `);
}

async function applyV6(database: SQLite.SQLiteDatabase) {
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      role       TEXT NOT NULL,
      content    TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    INSERT OR REPLACE INTO schema_version (version) VALUES (${SCHEMA_VERSION});
  `);
}

async function applyV7(database: SQLite.SQLiteDatabase) {
  try {
    await database.execAsync(`ALTER TABLE user ADD COLUMN health_connected INTEGER DEFAULT 0`);
  } catch {
    // column may already exist
  }
  await database.execAsync(`INSERT OR REPLACE INTO schema_version (version) VALUES (${SCHEMA_VERSION})`);
}

async function applyV5(database: SQLite.SQLiteDatabase) {
  await database.execAsync(`
    ALTER TABLE user ADD COLUMN water_goal INTEGER DEFAULT 8;

    INSERT OR REPLACE INTO schema_version (version) VALUES (${SCHEMA_VERSION});
  `);
}

async function applyV4(database: SQLite.SQLiteDatabase) {
  await database.execAsync(`
    ALTER TABLE user ADD COLUMN body_fat_pct REAL;

    INSERT OR REPLACE INTO schema_version (version) VALUES (${SCHEMA_VERSION});
  `);
}

async function applyV3(database: SQLite.SQLiteDatabase) {
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS weight_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      weight_lbs REAL NOT NULL,
      entry_date TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_weight_date ON weight_log(entry_date);

    INSERT OR REPLACE INTO schema_version (version) VALUES (${SCHEMA_VERSION});
  `);
}

async function applyV8(database: SQLite.SQLiteDatabase) {
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS recipe (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      servings   REAL NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recipe_items (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      recipe_id    INTEGER NOT NULL,
      food_id      INTEGER NOT NULL,
      quantity     REAL NOT NULL,
      serving_unit TEXT NOT NULL DEFAULT 'g',
      FOREIGN KEY (recipe_id) REFERENCES recipe(id) ON DELETE CASCADE,
      FOREIGN KEY (food_id) REFERENCES food(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_recipe_items_recipe ON recipe_items(recipe_id);

    INSERT OR REPLACE INTO schema_version (version) VALUES (${SCHEMA_VERSION});
  `);
}

async function applyV1(database: SQLite.SQLiteDatabase) {
  await database.execAsync(`
    -- Single-row table: user profile + targets
    CREATE TABLE IF NOT EXISTS user (
      id                INTEGER PRIMARY KEY,
      email             TEXT NOT NULL UNIQUE,
      password_hash     TEXT NOT NULL,
      first_name        TEXT,
      last_name         TEXT,
      sex               TEXT,
      age               INTEGER,
      height_cm         REAL,
      current_weight_kg REAL,
      activity_level    TEXT,
      goal_weight_kg    REAL,
      goal_type         TEXT,
      calorie_target    INTEGER,
      protein_target    INTEGER,
      carb_target       INTEGER,
      fat_target        INTEGER,
      units             TEXT DEFAULT 'imperial'
    );

    -- Food catalog. Nutrition stored per 100g. NULL = not reported, 0 = genuinely zero.
    CREATE TABLE IF NOT EXISTS food (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      barcode          TEXT,
      name             TEXT NOT NULL,
      brand            TEXT,
      serving_size     REAL,
      serving_unit     TEXT DEFAULT 'g',
      ingredients_text TEXT,
      source           TEXT NOT NULL DEFAULT 'off',
      off_status       TEXT,
      created_at       TEXT NOT NULL,

      -- Macros (per 100g)
      calories         REAL,
      total_fat_g      REAL,
      sat_fat_g        REAL,
      trans_fat_g      REAL,
      cholesterol_mg   REAL,
      sodium_mg        REAL,
      total_carbs_g    REAL,
      fiber_g          REAL,
      total_sugars_g   REAL,
      added_sugars_g   REAL,
      protein_g        REAL,

      -- Micros (per 100g)
      vitamin_d_ug     REAL,
      calcium_mg       REAL,
      iron_mg          REAL,
      potassium_mg     REAL
    );

    -- The log: one row per food eaten. Nutrition computed at read time from linked food.
    CREATE TABLE IF NOT EXISTS diary_entries (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      food_id      INTEGER NOT NULL,
      entry_date   TEXT NOT NULL,
      meal_type    TEXT NOT NULL,
      quantity     REAL NOT NULL,
      serving_unit TEXT NOT NULL DEFAULT 'g',
      created_at   TEXT NOT NULL,
      FOREIGN KEY (food_id) REFERENCES food(id) ON DELETE CASCADE
    );

    -- Indexes for common reads
    CREATE INDEX IF NOT EXISTS idx_diary_date    ON diary_entries(entry_date);
    CREATE INDEX IF NOT EXISTS idx_diary_food    ON diary_entries(food_id);
    CREATE INDEX IF NOT EXISTS idx_food_barcode  ON food(barcode);

    -- No seed user — created on signup

    -- Record schema version
    INSERT OR REPLACE INTO schema_version (version) VALUES (${SCHEMA_VERSION});
  `);
}
