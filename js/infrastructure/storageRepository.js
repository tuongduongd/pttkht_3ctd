/**
 * Tầng 2 (Infrastructure): Repository lưu trữ 22 tập thực thể vào localStorage
 * (kèm fallback bộ nhớ cho môi trường Node test), hỗ trợ Reset Seed, Export/Import JSON.
 */
import { createSeedDatabase } from './seedData.js';
import { DOMAIN_EVENTS, eventBus } from '../domain/events.js';
import { syncChannel } from './syncChannel.js';

const DB_STORAGE_KEY = 'biahoi_pos_db_v1';
const SESSION_STORAGE_KEY = 'biahoi_pos_session_v1';

class StorageRepository {
    constructor() {
        this.memoryFallback = new Map();
        this._cachedDb = null;
    }

    _hasLocalStorage() {
        try {
            return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
        } catch {
            return false;
        }
    }

    _getRaw(key) {
        if (this._hasLocalStorage()) {
            return window.localStorage.getItem(key);
        }
        return this.memoryFallback.get(key) ?? null;
    }

    _setRaw(key, val) {
        if (this._hasLocalStorage()) {
            window.localStorage.setItem(key, val);
        } else {
            this.memoryFallback.set(key, val);
        }
    }

    _clone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    _ensureAuxCollections(db) {
        if (!Array.isArray(db.nhat_ky_kiem_toan)) db.nhat_ky_kiem_toan = [];
        if (!Array.isArray(db.thong_bao)) db.thong_bao = [];
        if (!Array.isArray(db.processed_idempotency_keys)) db.processed_idempotency_keys = [];
        if (!Array.isArray(db.lich_phan_ca)) db.lich_phan_ca = [];
        if (!Array.isArray(db.hoa_don_dien_tu)) db.hoa_don_dien_tu = [];
        if (!Array.isArray(db.yeu_cau_ho_tro)) db.yeu_cau_ho_tro = [];
        if (!Array.isArray(db.nhan_ca_log)) db.nhan_ca_log = [];
        return db;
    }

    load() {
        if (this._cachedDb) {
            return this._clone(this._ensureAuxCollections(this._cachedDb));
        }
        const raw = this._getRaw(DB_STORAGE_KEY);
        if (!raw) {
            const seed = this._ensureAuxCollections(createSeedDatabase());
            this._cachedDb = seed;
            this._setRaw(DB_STORAGE_KEY, JSON.stringify(seed));
            return this._clone(seed);
        }
        try {
            const parsed = this._ensureAuxCollections(JSON.parse(raw));
            this._cachedDb = parsed;
            return this._clone(parsed);
        } catch {
            const seed = this._ensureAuxCollections(createSeedDatabase());
            this._cachedDb = seed;
            this._setRaw(DB_STORAGE_KEY, JSON.stringify(seed));
            return this._clone(seed);
        }
    }

    reloadFromStorage() {
        this._cachedDb = null;
        return this.load();
    }

    save(db, reason = 'mutation', broadcast = true) {
        const snapshot = this._clone(db);
        this._cachedDb = snapshot;
        this._setRaw(DB_STORAGE_KEY, JSON.stringify(snapshot));
        eventBus.emit(DOMAIN_EVENTS.DATA_MUTATED, { reason });
        if (broadcast) {
            syncChannel.broadcast({ type: 'DB_UPDATED', reason, at: Date.now() });
        }
        return snapshot;
    }

    /**
     * Thực hiện cập nhật nguyên tử giả lập Transaction.
     * Hàm mutatorFn(db) trả về giá trị result; nếu ném lỗi thì rollback tự động (không save).
     */
    mutate(mutatorFn, reason = 'mutation') {
        const draft = this.load();
        const result = mutatorFn(draft);
        this.save(draft, reason, true);
        return result;
    }

    nextId(collection, idField) {
        if (!Array.isArray(collection) || collection.length === 0) return 1;
        let max = 0;
        for (const row of collection) {
            const val = Number(row[idField]) || 0;
            if (val > max) max = val;
        }
        return max + 1;
    }

    resetToSeed() {
        const seed = createSeedDatabase();
        this.save(seed, 'reset_seed', true);
        return this._clone(seed);
    }

    exportJson() {
        return JSON.stringify(this.load(), null, 2);
    }

    importJson(jsonStr) {
        const parsed = JSON.parse(jsonStr);
        if (!parsed || !Array.isArray(parsed.ban) || !Array.isArray(parsed.mon_an)) {
            throw new Error('File JSON không đúng cấu trúc dữ liệu Bia Hơi POS.');
        }
        this._ensureAuxCollections(parsed);
        this.save(parsed, 'import_json', true);
        return parsed;
    }

    getSession() {
        const raw = this._getRaw(SESSION_STORAGE_KEY);
        if (!raw) return null;
        try {
            return JSON.parse(raw);
        } catch {
            return null;
        }
    }

    saveSession(sessionObj) {
        if (!sessionObj) {
            if (this._hasLocalStorage()) {
                window.localStorage.removeItem(SESSION_STORAGE_KEY);
            } else {
                this.memoryFallback.delete(SESSION_STORAGE_KEY);
            }
            return;
        }
        this._setRaw(SESSION_STORAGE_KEY, JSON.stringify(sessionObj));
    }
}

export const storageRepository = new StorageRepository();
