
import { beforeEach, describe, expect, test } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

import app from '../app.js';
import { seedStandardRoles } from '../src/models/roles.js';
import User from '../src/models/schemas/users.js';

describe('Authentication', () => {
    beforeEach(async () => {
        await User.createIndexes();
        await seedStandardRoles();
    });

    test('GET /auth/login displays the login page', async () => {
        const response = await request(app).get('/auth/login');

        expect(response.status).toBe(200);
        expect(response.text).toContain('Sign In');
    });

    test('GET /auth/register displays the registration page', async () => {
        const response = await request(app).get('/auth/register');

        expect(response.status).toBe(200);
        expect(response.text).toContain('Create Account');
    });

    test('POST /auth/register creates a new user account', async () => {
        const response = await request(app)
            .post('/auth/register')
            .send({
                displayName: 'Test User',
                username: 'testuser',
                email: 'testuser@example.com',
                password: 'TestPassword123'
            });

        expect(response.status).toBe(302);
        expect(response.headers.location).toBe('/auth/login');

        const user = await User.findOne({ username: 'testuser' });

        expect(user).not.toBeNull();
        expect(user.email).toBe('testuser@example.com');
    });

    test('POST /auth/register stores a hashed password instead of plain text', async () => {
        await request(app)
            .post('/auth/register')
            .send({
                displayName: 'Hash Test User',
                username: 'hashtestuser',
                email: 'hashtest@example.com',
                password: 'TestPassword123'
            });

        const user = await User.findOne({
            username: 'hashtestuser'
        }).select('+passwordHash');

        expect(user).not.toBeNull();
        expect(user.passwordHash).toBeDefined();
        expect(user.passwordHash).not.toBe('TestPassword123');

        const passwordMatches = await bcrypt.compare(
            'TestPassword123',
            user.passwordHash
        );

        expect(passwordMatches).toBe(true);
    });

    test('POST /auth/register rejects missing required fields', async () => {
        const response = await request(app)
            .post('/auth/register')
            .send({
                username: 'missingfields',
                password: 'TestPassword123'
            });

        expect(response.status).toBe(400);
        expect(response.text).toContain('Please complete all required fields.');

        const user = await User.findOne({
            username: 'missingfields'
        });

        expect(user).toBeNull();
    });

    test('POST /auth/register rejects usernames shorter than three characters', async () => {
        const response = await request(app)
            .post('/auth/register')
            .send({
                displayName: 'Test User',
                username: 'ab',
                email: 'shortname@example.com',
                password: 'TestPassword123'
            });

        expect(response.status).toBe(400);
        expect(response.text).toContain(
            'Your username must be between 3 and 30 characters.'
        );
    });

    test('POST /auth/register rejects passwords shorter than eight characters', async () => {
        const response = await request(app)
            .post('/auth/register')
            .send({
                displayName: 'Test User',
                username: 'shortpasstest',
                email: 'shortpass@example.com',
                password: 'short'
            });

        expect(response.status).toBe(400);
        expect(response.text).toContain(
            'Your password must contain at least 8 characters.'
        );

        const user = await User.findOne({
            username: 'shortpasstest'
        });

        expect(user).toBeNull();
    });

    test('POST /auth/register rejects duplicate usernames', async () => {
        const user = {
            displayName: 'Test User',
            username: 'duplicateuser',
            email: 'first@example.com',
            password: 'TestPassword123'
        };

        await request(app).post('/auth/register').send(user);

        const response = await request(app)
            .post('/auth/register')
            .send({
                ...user,
                email: 'second@example.com'
            });

        expect(response.status).toBe(409);
        expect(response.text).toContain('already registered');

        const users = await User.find({
            username: 'duplicateuser'
        });

        expect(users).toHaveLength(1);
    });

    test('POST /auth/register rejects duplicate email addresses', async () => {
        const user = {
            displayName: 'Test User',
            username: 'firstemailuser',
            email: 'shared@example.com',
            password: 'TestPassword123'
        };

        await request(app).post('/auth/register').send(user);

        const response = await request(app)
            .post('/auth/register')
            .send({
                ...user,
                username: 'secondemailuser'
            });

        expect(response.status).toBe(409);
        expect(response.text).toContain('already registered');

        const users = await User.find({
            email: 'shared@example.com'
        });

        expect(users).toHaveLength(1);
    });

    test('POST /auth/login rejects incorrect passwords', async () => {
        await request(app).post('/auth/register').send({
            displayName: 'Test User',
            username: 'loginuser',
            email: 'loginuser@example.com',
            password: 'CorrectPassword123'
        });

        const response = await request(app)
            .post('/auth/login')
            .send({
                identifier: 'loginuser',
                password: 'WrongPassword123'
            });

        expect(response.status).toBe(401);
        expect(response.text).toContain(
            'Invalid username/email or password'
        );
    });

    test('POST /auth/login creates a session for a valid user', async () => {
        const agent = request.agent(app);

        await agent.post('/auth/register').send({
            displayName: 'Test User',
            username: 'sessionuser',
            email: 'sessionuser@example.com',
            password: 'TestPassword123'
        });

        const loginResponse = await agent
            .post('/auth/login')
            .send({
                identifier: 'sessionuser',
                password: 'TestPassword123'
            });

        expect(loginResponse.status).toBe(302);
        expect(loginResponse.headers.location).toBe('/');

        const pageResponse = await agent.get('/auth/login');

        expect(pageResponse.status).toBe(302);
        expect(pageResponse.headers.location).toBe('/');
    });

    test('POST /auth/logout destroys the user session', async () => {
        const agent = request.agent(app);

        await agent.post('/auth/register').send({
            displayName: 'Test User',
            username: 'logoutuser',
            email: 'logoutuser@example.com',
            password: 'TestPassword123'
        });

        await agent.post('/auth/login').send({
            identifier: 'logoutuser',
            password: 'TestPassword123'
        });

        const logoutResponse = await agent.post('/auth/logout');

        expect(logoutResponse.status).toBe(302);
        expect(logoutResponse.headers.location).toBe('/auth/login');

        const loginPageResponse = await agent.get('/auth/login');

        expect(loginPageResponse.status).toBe(200);
    });
});
