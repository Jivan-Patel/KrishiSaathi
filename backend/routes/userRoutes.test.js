const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const express = require('express');
const User = require('../models/User');

const users = new Map();
const originalFindOne = User.findOne;
const originalSave = User.prototype.save;
let server;
let baseUrl;

before(async () => {
    User.findOne = (query) => {
        const result = users.get(query.email) || null;
        return {
            select: async () => result,
            then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
        };
    };
    User.prototype.save = async function save() {
        users.set(this.email, this);
        return this;
    };

    const app = express();
    app.use(express.json());
    app.use('/api/users', require('./userRoutes'));
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    User.findOne = originalFindOne;
    User.prototype.save = originalSave;
    await new Promise(resolve => server.close(resolve));
});

test('signup stores a password hash and does not return it', async () => {
    const response = await fetch(`${baseUrl}/api/users/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Test Farmer', email: 'farmer@example.test', password: 'secret123', role: 'farmer' }),
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.match(users.get('farmer@example.test').password, /^\$2[aby]\$/);
    assert.equal(body.password, undefined);
});

test('login accepts a hashed password and rejects an incorrect password', async () => {
    const login = password => fetch(`${baseUrl}/api/users/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'farmer@example.test', password }),
    });

    const accepted = await login('secret123');
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).password, undefined);
    assert.equal((await login('incorrect')).status, 401);
});

test('successful login upgrades an existing plaintext password', async () => {
    const legacyUser = new User({
        username: 'Legacy Farmer',
        email: 'legacy@example.test',
        password: 'legacy-secret',
        role: 'farmer',
    });
    users.set(legacyUser.email, legacyUser);

    const response = await fetch(`${baseUrl}/api/users/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: legacyUser.email, password: 'legacy-secret' }),
    });

    assert.equal(response.status, 200);
    assert.equal(await bcrypt.compare('legacy-secret', legacyUser.password), true);
});

test('legacy GET login endpoint does not authenticate', async () => {
    const response = await fetch(`${baseUrl}/api/users?email=farmer%40example.test&password=secret123`);
    assert.equal(response.status, 404);
});
