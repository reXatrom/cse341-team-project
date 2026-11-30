
import { beforeEach, describe, expect, test } from 'vitest';
import request from 'supertest';

import app from '../app.js';
import User from '../src/models/schemas/users.js';
import { createUser } from '../src/models/users.js';
import { getRoleByName, seedStandardRoles } from '../src/models/roles.js';

describe('User Management API', () => {
    beforeEach(async () => {
        await User.createIndexes();
        await seedStandardRoles();
    });

    async function createAndLoginUser(username, roleName = 'user') {
        const role = await getRoleByName(roleName);

        const user = await createUser({
            displayName: 'Test User',
            username,
            email: `${username}@example.com`,
            password: 'TestPassword123',
            role: role._id
        });

        const agent = request.agent(app);

        const loginResponse = await agent
            .post('/auth/login')
            .send({
                identifier: username,
                password: 'TestPassword123'
            });

        expect(loginResponse.status).toBe(302);

        return { user, agent, role };
    }

    function expectSafeUser(user) {
        expect(user).not.toHaveProperty('passwordHash');
        expect(user).not.toHaveProperty('password');
    }

    describe('GET /api/users', () => {
        test('rejects requests from unauthenticated visitors', async () => {
            const response = await request(app).get('/api/users');

            expect(response.status).toBe(401);
        });

        test('allows an administrator to retrieve all users without password hashes', async () => {
            const { agent } = await createAndLoginUser(
                'readadmin',
                'admin'
            );

            await createAndLoginUser('readuser');

            const response = await agent.get('/api/users');

            expect(response.status).toBe(200);
            expect(Array.isArray(response.body)).toBe(true);
            expect(response.body.length).toBeGreaterThanOrEqual(2);

            response.body.forEach(expectSafeUser);
        });

        test('allows a regular user to retrieve only their own account', async () => {
            const { user, agent } = await createAndLoginUser(
                'readself'
            );

            await createAndLoginUser('readanother');

            const response = await agent.get('/api/users');

            expect(response.status).toBe(200);
            expect(response.body).toHaveLength(1);
            expect(response.body[0]._id).toBe(user._id.toString());

            expectSafeUser(response.body[0]);
        });
    });

    describe('GET /api/users/:id', () => {
        test('rejects requests from unauthenticated visitors', async () => {
            const { user } = await createAndLoginUser('readunauth');

            const response = await request(app).get(
                `/api/users/${user._id}`
            );

            expect(response.status).toBe(401);
        });

        test('allows an administrator to retrieve another user', async () => {
            const { agent } = await createAndLoginUser(
                'singleadmin',
                'admin'
            );

            const { user } = await createAndLoginUser('singleuser');

            const response = await agent.get(
                `/api/users/${user._id}`
            );

            expect(response.status).toBe(200);
            expect(response.body._id).toBe(user._id.toString());
            expectSafeUser(response.body);
        });

        test('allows a regular user to retrieve their own account', async () => {
            const { user, agent } = await createAndLoginUser(
                'singleowner'
            );

            const response = await agent.get(
                `/api/users/${user._id}`
            );

            expect(response.status).toBe(200);
            expect(response.body._id).toBe(user._id.toString());
            expectSafeUser(response.body);
        });

        test('prevents a regular user from retrieving another user account', async () => {
            const { agent } = await createAndLoginUser(
                'singleblocked'
            );

            const { user } = await createAndLoginUser('singleother');

            const response = await agent.get(
                `/api/users/${user._id}`
            );

            expect(response.status).toBe(403);
            expect(response.body.error).toBe(
                'You cannot view this user.'
            );
        });

        test('rejects an invalid user ID', async () => {
            const { agent } = await createAndLoginUser(
                'singleinvalid',
                'admin'
            );

            const response = await agent.get(
                '/api/users/not-an-object-id'
            );

            expect(response.status).toBe(400);
            expect(response.body.error).toBe('Invalid user ID.');
        });

        test('returns 404 when the requested user does not exist', async () => {
            const { agent } = await createAndLoginUser(
                'singlemissing',
                'admin'
            );

            const response = await agent.get(
                '/api/users/507f1f77bcf86cd799439011'
            );

            expect(response.status).toBe(404);
            expect(response.body.error).toBe('User not found.');
        });
    });

    test('prevents a regular user from changing their own role to admin', async () => {
        const { user, agent, role } = await createAndLoginUser(
            'regularroletest'
        );

        const adminRole = await getRoleByName('admin');

        const response = await agent
            .put(`/api/users/${user._id}`)
            .send({
                role: adminRole._id
            });

        expect(response.status).toBe(403);
        expect(response.body.error).toBe(
            'You cannot change your account role.'
        );

        const unchangedUser = await User.findById(user._id);

        expect(unchangedUser.role.toString()).toBe(role._id.toString());
    });

    test('rejects passwords shorter than eight characters', async () => {
        const { user, agent } = await createAndLoginUser(
            'shortpasswordtest'
        );

        const response = await agent
            .put(`/api/users/${user._id}`)
            .send({
                password: 'short'
            });

        expect(response.status).toBe(400);

        const unchangedUser = await User.findById(user._id);

        expect(unchangedUser).not.toBeNull();
    });

    test('successfully updates an account', async () => {
        const { user, agent } = await createAndLoginUser(
            'successfulupdatetest'
        );

        const response = await agent
            .put(`/api/users/${user._id}`)
            .send({
                displayName: 'Updated Test User',
                email: 'updateduser@example.com'
            });

        expect(response.status).toBe(200);
        expect(response.body.message).toBe('User updated successfully.');

        const updatedUser = await User.findById(user._id);

        expect(updatedUser.displayName).toBe('Updated Test User');
        expect(updatedUser.email).toBe('updateduser@example.com');
    });

    test('successfully deletes an account', async () => {
        const { user, agent } = await createAndLoginUser(
            'successfuldeletetest'
        );

        const response = await agent.delete(
            `/api/users/${user._id}`
        );

        expect(response.status).toBe(200);
        expect(response.body.message).toBe('User deleted successfully.');
        expect(response.body.redirect).toBe('/auth/login');

        const deletedUser = await User.findById(user._id);

        expect(deletedUser).toBeNull();
    });
});
