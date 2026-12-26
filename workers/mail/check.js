// “点出兔子”验证：出题、验题、一次性和每日次数。
// 题目本身不存：答案用 CHALLENGE_KEY 签名后交给访客，用过的题号和当天次数记在 Gate（Durable Object）里。

import { DurableObject } from 'cloudflare:workers';
import { PALETTE, PICTURES } from './pictures.js';

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const TILE = 48;              // 每张小图的边长（像素）
const TILES = 6;
const LIFETIME = 10 * 60000;  // 题目有效 10 分钟
export const WORK = { rounds: 10, bits: 16 }; // 浏览器要算 10 轮，每轮平均试 6 万多次

const random = function (n) { return crypto.getRandomValues(new Uint32Array(1))[0] % n; };
const hex = function (buffer) { return Array.from(new Uint8Array(buffer), function (b) { return b.toString(16).padStart(2, '0'); }).join(''); };

async function sign(env, text) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.CHALLENGE_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}

// 每次换底色、位置、左右方向，再撒一点杂点，同一张图不会两次完全一样
function drawTile(name) {
    const group = PICTURES[name];
    const picture = group[random(group.length)];
    const flip = random(2) === 1;
    const left = random(TILE - picture.width + 1);
    const top = name === 'bunny' ? TILE - picture.height : random(TILE - picture.height + 1);
    const out = new Array(TILE * TILE).fill('.');
    for (let y = 0; y < picture.height; y++) {
        for (let x = 0; x < picture.width; x++) {
            const pixel = picture.pixels[y * picture.width + (flip ? picture.width - 1 - x : x)];
            if (pixel !== '.') out[(top + y) * TILE + left + x] = pixel;
        }
    }
    for (let i = 0; i < 60; i++) out[random(out.length)] = CHARS[random(PALETTE.length)];
    return out.join('');
}

export async function makeChallenge(env) {
    const decoys = Object.keys(PICTURES).filter(function (name) { return name !== 'bunny'; });
    const names = [];
    while (names.length < TILES - 1) names.push(decoys.splice(random(decoys.length), 1)[0]);
    const answer = random(TILES);
    names.splice(answer, 0, 'bunny');
    const id = hex(crypto.getRandomValues(new Uint8Array(16)));
    const expires = Date.now() + LIFETIME;
    return {
        id: id,
        expires: expires,
        seal: await sign(env, 'seal|' + id + '|' + expires),
        key: await sign(env, 'answer|' + id + '|' + expires + '|' + answer),
        work: WORK,
        size: TILE,
        palette: PALETTE,
        tiles: names.map(drawTile)
    };
}

async function workDone(id, proof) {
    if (!Array.isArray(proof) || proof.length !== WORK.rounds) return false;
    for (let round = 0; round < WORK.rounds; round++) {
        if (!Number.isSafeInteger(proof[round]) || proof[round] < 0) return false;
        const hash = new DataView(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id + ':' + round + ':' + proof[round])));
        if (Math.clz32(hash.getUint32(0)) < WORK.bits) return false;
    }
    return true;
}

// 返回 'ok'，或拒绝的原因：expired 过期 / check 伪造或没算 / used 用过 / answer 选错
export async function checkAnswer(env, check) {
    if (!check || typeof check !== 'object' || !/^[0-9a-f]{32}$/.test(check.id) || !Number.isSafeInteger(check.expires)) return 'check';
    if (check.seal !== await sign(env, 'seal|' + check.id + '|' + check.expires)) return 'check';
    if (check.expires < Date.now()) return 'expired';
    if (!await workDone(check.id, check.proof)) return 'check';
    // 不论对错，一道题只能交一次，猜错就得重新出题、重新计算
    if (!await gate(env).spend(check.id, check.expires)) return 'used';
    if (check.key !== await sign(env, 'answer|' + check.id + '|' + check.expires + '|' + check.answer)) return 'answer';
    return 'ok';
}

export function gate(env) {
    return env.GATE.get(env.GATE.idFromName('gate'));
}

// 访客只记签名后的代号，不存 IP；IPv6 按 /64 算同一个人
export async function visitorKey(env, ip) {
    const day = new Date().toISOString().slice(0, 10);
    const network = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
    return (await sign(env, 'visitor|' + day + '|' + network)).slice(0, 24);
}

export class Gate extends DurableObject {
    constructor(state, env) {
        super(state, env);
        this.sql = state.storage.sql;
        this.sql.exec('CREATE TABLE IF NOT EXISTS used (id TEXT PRIMARY KEY, expires INTEGER)');
        this.sql.exec('CREATE TABLE IF NOT EXISTS sent (day TEXT, visitor TEXT, count INTEGER, PRIMARY KEY (day, visitor))');
    }

    // 题号第一次用返回 true
    spend(id, expires) {
        this.sql.exec('DELETE FROM used WHERE expires < ?', Date.now());
        if (this.sql.exec('SELECT 1 FROM used WHERE id = ?', id).toArray().length) return false;
        this.sql.exec('INSERT INTO used VALUES (?, ?)', id, expires);
        return true;
    }

    // 占一个今天的名额；满了返回 false
    reserve(visitor, perVisitor, everyone) {
        const day = new Date().toISOString().slice(0, 10);
        this.sql.exec('DELETE FROM sent WHERE day <> ?', day);
        const mine = this.sql.exec('SELECT count FROM sent WHERE visitor = ?', visitor).toArray()[0];
        const all = this.sql.exec('SELECT COALESCE(SUM(count), 0) AS n FROM sent').one().n;
        if ((mine && mine.count >= perVisitor) || all >= everyone) return false;
        this.sql.exec('INSERT INTO sent VALUES (?, ?, 1) ON CONFLICT (day, visitor) DO UPDATE SET count = count + 1', day, visitor);
        return true;
    }

    // 没发出去的不算
    release(visitor) {
        this.sql.exec('UPDATE sent SET count = count - 1 WHERE visitor = ? AND count > 0', visitor);
    }
}
