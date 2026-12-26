// Mail 防刷用的后台计算（Web Worker，由 mail.js 启动）：
// 给每一轮找一个数 n，使 SHA-256(题号:轮次:n) 开头有 bits 个 0。发一封信只要一两秒，成千上万封就很贵。
// 收到 { id, rounds, bits }，每算完一轮发回 { done }，最后发回 { proof }。

const K = new Uint32Array(64);
(function () {
    // 前 64 个质数立方根的小数部分
    let count = 0;
    for (let n = 2; count < 64; n++) {
        let prime = true;
        for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
        if (prime) K[count++] = (Math.cbrt(n) % 1) * 4294967296;
    }
})();

const W = new Uint32Array(64);

// 只处理一个分组（不超过 55 个字符的 ASCII），返回哈希的前 32 位
function hashHead(text) {
    W.fill(0);
    for (let i = 0; i < text.length; i++) W[i >> 2] |= text.charCodeAt(i) << (24 - (i & 3) * 8);
    W[text.length >> 2] |= 0x80 << (24 - (text.length & 3) * 8);
    W[15] = text.length * 8;
    for (let i = 16; i < 64; i++) {
        const x = W[i - 15], y = W[i - 2];
        W[i] = W[i - 16] + W[i - 7]
            + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3)
            + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10);
    }
    let a = 0x6a09e667, b = 0xbb67ae85, c = 0x3c6ef372, d = 0xa54ff53a;
    let e = 0x510e527f, f = 0x9b05688c, g = 0x1f83d9ab, h = 0x5be0cd19;
    for (let i = 0; i < 64; i++) {
        const s1 = (e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7);
        const t1 = h + s1 + (e & f ^ ~e & g) + K[i] + W[i] | 0;
        const s0 = (a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10);
        const t2 = s0 + (a & b ^ a & c ^ b & c) | 0;
        h = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0;
    }
    return a + 0x6a09e667 | 0;
}

self.addEventListener('message', function (event) {
    const job = event.data;
    const proof = [];
    for (let round = 0; round < job.rounds; round++) {
        const prefix = job.id + ':' + round + ':';
        let n = 0;
        while (Math.clz32(hashHead(prefix + n)) < job.bits) n++;
        proof.push(n);
        self.postMessage({ done: round + 1 });
    }
    self.postMessage({ proof: proof });
});
