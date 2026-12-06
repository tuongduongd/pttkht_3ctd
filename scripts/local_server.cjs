'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const CANDIDATE_PORTS = [5502, 5503, 5505, 5506, 5507, 5508, 5509, 5510, 8080, 8081, 8888, 0];

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2'
};

function createRequestHandler() {
    return (req, res) => {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        let relPath = decodeURIComponent(reqUrl.pathname);
        if (relPath === '/') relPath = '/index.html';

        const targetPath = path.resolve(ROOT_DIR, `.${relPath}`);
        if (!targetPath.startsWith(ROOT_DIR)) {
            res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Forbidden');
            return;
        }

        fs.stat(targetPath, (statErr, stats) => {
            if (statErr) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Not Found');
                return;
            }
            const filePath = stats.isDirectory() ? path.join(targetPath, 'index.html') : targetPath;
            const ext = path.extname(filePath).toLowerCase();
            const mime = MIME_TYPES[ext] || 'application/octet-stream';

            fs.readFile(filePath, (readErr, data) => {
                if (readErr) {
                    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                    res.end('Not Found');
                    return;
                }
                res.writeHead(200, {
                    'Content-Type': mime,
                    'Cache-Control': 'no-store'
                });
                res.end(data);
            });
        });
    };
}

function listenOnPort(server, port) {
    return new Promise((resolve, reject) => {
        const onError = (err) => {
            server.off('listening', onListening);
            reject(err);
        };
        const onListening = () => {
            server.off('error', onError);
            resolve(server.address().port);
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, '127.0.0.1');
    });
}

async function main() {
    const noBrowser = process.argv.includes('--no-browser');
    const server = http.createServer(createRequestHandler());

    let boundPort = null;
    let lastError = null;
    for (const port of CANDIDATE_PORTS) {
        try {
            boundPort = await listenOnPort(server, port);
            break;
        } catch (err) {
            lastError = err;
        }
    }

    if (boundPort === null) {
        console.error(`[LOI] Khong the mo cong localhost nao: ${lastError?.message}`);
        process.exit(1);
    }

    const url = `http://localhost:${boundPort}`;
    console.log('========================================================');
    console.log(`  BIA HOI POS - DANG CHAY TAI ${url}`);
    console.log(`  Thu muc goc: ${ROOT_DIR}`);
    console.log('  Nhan Ctrl+C hoac dong cua so nay de tat server.');
    console.log('========================================================');

    if (!noBrowser) {
        setTimeout(() => {
            const child = spawn('cmd', ['/c', 'start', '', url], {
                detached: true,
                stdio: 'ignore'
            });
            child.unref();
        }, 400);
    }
}

main();
