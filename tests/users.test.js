
import { beforeEach, describe, expect, test } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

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

    async function createTestUser(username, roleName = 'user') {
        const role = await getRoleByName(roleName);

        return createUser({
            displayName: 'Test User',
            username,
            email: `${username}@example.com`,
            password: 'TestPassword123',
            role: role._id
        });
    }

    function expectSafeUser(user) {
        expect(user).not.toHaveProperty('passwordHash');
        expect(user).not.toHaveProperty('password');
    }

    describe('User Pagination', () => {
        test('returns the first page with the default pagination settings', async () => {
            const { agent } = await createAndLoginUser(
                'paginationadmin',
                'admin'
            );

            for (let i = 1; i <= 11; i++) {
                await createTestUser(`paginationpageuser${i}`);
            }

            const response = await agent.get('/api/users');

            expect(response.status).toBe(200);
            expect(response.body.data).toHaveLength(10);

            expect(response.body.meta).toEqual({
                page: 1,
                limit: 10,
                totalItems: 12,
                totalPages: 2,
                hasNextPage: true,
                hasPreviousPage: false
            });

            response.body.data.forEach(expectSafeUser);
        });

        test('returns the requested number of users per page', async () => {
            const { agent } = await createAndLoginUser(
                'paginationlimitadmin',
                'admin'
            );

            for (let i = 1; i <= 11; i++) {
                await createTestUser(`paginationlimituser${i}`);
            }

            const response = await agent.get('/api/users?page=1&limit=5');

            expect(response.status).toBe(200);
            expect(response.body.data).toHaveLength(5);
            expect(response.body.meta).toEqual({
                page: 1,
                limit: 5,
                totalItems: 12,
                totalPages: 3,
                hasNextPage: true,
                hasPreviousPage: false
            });
        });

        test('returns the correct users and metadata for the second page', async () => {
            const { agent } = await createAndLoginUser(
                'paginationadmin',
                'admin'
            );

            for (let i = 1; i <= 11; i++) {
                await createTestUser(`paginationpageuser${i}`);
            }

            const response = await agent.get('/api/users?page=2&limit=5');

            expect(response.status).toBe(200);
            expect(response.body.data).toHaveLength(5);

            expect(response.body.data.map(user => user.username)).toEqual([
                'paginationpageuser3',
                'paginationpageuser4',
                'paginationpageuser5',
                'paginationpageuser6',
                'paginationpageuser7'
            ]);

            expect(response.body.meta).toEqual({
                page: 2,
                limit: 5,
                totalItems: 12,
                totalPages: 3,
                hasNextPage: true,
                hasPreviousPage: true
            });
        });

        test('returns the remaining users on the final page', async () => {
            const { agent } = await createAndLoginUser(
                'paginationadmin',
                'admin'
            );

            for (let i = 1; i <= 11; i++) {
                await createTestUser(`paginationpageuser${i}`);
            }

            const response = await agent.get('/api/users?page=3&limit=5');

            expect(response.status).toBe(200);
            expect(response.body.data).toHaveLength(2);

            expect(response.body.meta).toEqual({
                page: 3,
                limit: 5,
                totalItems: 12,
                totalPages: 3,
                hasNextPage: false,
                hasPreviousPage: true
            });
        });

        test('returns an empty data array when the requested page is beyond the available pages', async () => {
            const { agent } = await createAndLoginUser(
                'paginationadmin',
                'admin'
            );

            for (let i = 1; i <= 11; i++) {
                await createTestUser(`paginationpageuser${i}`);
            }

            const response = await agent.get('/api/users?page=5&limit=10');

            expect(response.status).toBe(200);
            expect(response.body.data).toHaveLength(0);
            expect(response.body.meta.totalItems).toBe(12);
            expect(response.body.meta.totalPages).toBe(2);
        });

        test.each(['0', '-1', '1.5', 'abc'])(
            'rejects an invalid page value: %s',
            async (page) => {
                const { agent } = await createAndLoginUser(
                    'paginationinvalidpage',
                    'admin'
                );

                const response = await agent.get(
                    `/api/users?page=${page}`
                );

                expect(response.status).toBe(400);
            }
        );

        test.each(['0', '-1', '1.5', 'abc', '101'])(
            'rejects an invalid limit value: %s',
            async (limit) => {
                const { agent } = await createAndLoginUser(
                    'paginationinvalidlimit',
                    'admin'
                );

                const response = await agent.get(
                    `/api/users?limit=${limit}`
                );

                expect(response.status).toBe(400);
            }
        );

        test('rejects an unsupported sort field', async () => {
            const { agent } = await createAndLoginUser(
                'paginationsortadmin',
                'admin'
            );

            const response = await agent.get(
                '/api/users?sort=passwordHash'
            );

            expect(response.status).toBe(400);
        });

        test('rejects an unsupported sort order', async () => {
            const { agent } = await createAndLoginUser(
                'paginationorderadmin',
                'admin'
            );

            const response = await agent.get(
                '/api/users?order=random'
            );

            expect(response.status).toBe(400);
        });
    });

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
            expect(Array.isArray(response.body.data)).toBe(true);
            expect(response.body.data.length).toBeGreaterThanOrEqual(2);

            response.body.data.forEach(expectSafeUser);

            expect(response.body.meta).toBeDefined();
        });

        test('allows a regular user to retrieve only their own account', async () => {
            const { user, agent } = await createAndLoginUser('readself');

            await createAndLoginUser('readanother');

            const response = await agent.get('/api/users');

            expect(response.status).toBe(200);
            expect(response.body.data).toHaveLength(1);
            expect(response.body.data[0]._id).toBe(user._id.toString());

            expectSafeUser(response.body.data[0]);

            expect(response.body.meta).toEqual({
                page: 1,
                limit: 1,
                totalItems: 1,
                totalPages: 1,
                hasNextPage: false,
                hasPreviousPage: false
            });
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
            const { user, agent } = await createAndLoginUser('singleowner');

            const response = await agent.get(
                `/api/users/${user._id}`
            );

            expect(response.status).toBe(200);
            expect(response.body._id).toBe(user._id.toString());
            expectSafeUser(response.body);
        });

        test('prevents a regular user from retrieving another user account', async () => {
            const { agent } = await createAndLoginUser('singleblocked');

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

    describe('PUT /api/users/:id', () => {
        test('rejects requests from unauthenticated visitors', async () => {
            const { user } = await createAndLoginUser('putunauth');

            const response = await request(app)
                .put(`/api/users/${user._id}`)
                .send({
                    displayName: 'Unauthorized Update'
                });

            expect(response.status).toBe(401);
        });

        test('prevents a regular user from updating another user', async () => {
            const { agent } = await createAndLoginUser('putblocked');

            const { user } = await createAndLoginUser('puttarget');

            const response = await agent
                .put(`/api/users/${user._id}`)
                .send({
                    displayName: 'Unauthorized Update'
                });

            expect(response.status).toBe(403);
            expect(response.body.error).toBe(
                'You cannot update this user.'
            );

            const unchangedUser = await User.findById(user._id);

            expect(unchangedUser.displayName).toBe('Test User');
        });

        test('allows an administrator to update another user', async () => {
            const { agent } = await createAndLoginUser(
                'putadmin',
                'admin'
            );

            const { user } = await createAndLoginUser('putadmintarget');

            const response = await agent
                .put(`/api/users/${user._id}`)
                .send({
                    displayName: 'Updated By Admin'
                });

            expect(response.status).toBe(200);
            expect(response.body.message).toBe(
                'User updated successfully.'
            );

            expectSafeUser(response.body.user);

            const updatedUser = await User.findById(user._id);

            expect(updatedUser.displayName).toBe('Updated By Admin');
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

            expect(unchangedUser.role.toString()).toBe(
                role._id.toString()
            );
        });

        test('rejects invalid user IDs', async () => {
            const { agent } = await createAndLoginUser(
                'putinvalid',
                'admin'
            );

            const response = await agent
                .put('/api/users/not-an-object-id')
                .send({
                    displayName: 'Invalid ID Update'
                });

            expect(response.status).toBe(400);
            expect(response.body.error).toBe('Invalid user ID.');
        });

        test('returns 404 when updating a nonexistent user', async () => {
            const { agent } = await createAndLoginUser(
                'putmissing',
                'admin'
            );

            const response = await agent
                .put('/api/users/507f1f77bcf86cd799439011')
                .send({
                    displayName: 'Missing User Update'
                });

            expect(response.status).toBe(404);
            expect(response.body.error).toBe('User not found.');
        });

        test('rejects unsupported update fields', async () => {
            const { user, agent } = await createAndLoginUser(
                'putunsupported'
            );

            const response = await agent
                .put(`/api/users/${user._id}`)
                .send({
                    isAdmin: true
                });

            expect(response.status).toBe(400);
            expect(response.body.error).toContain(
                'Unsupported update field'
            );
        });

        test('rejects an empty update object', async () => {
            const { user, agent } = await createAndLoginUser(
                'putempty'
            );

            const response = await agent
                .put(`/api/users/${user._id}`)
                .send({});

            expect(response.status).toBe(400);
            expect(response.body.error).toBe(
                'Provide at least one field to update.'
            );
        });

        test('rejects invalid email addresses', async () => {
            const { user, agent } = await createAndLoginUser(
                'putemail'
            );

            const response = await agent
                .put(`/api/users/${user._id}`)
                .send({
                    email: 'not-an-email'
                });

            expect(response.status).toBe(400);
            expect(response.body.error).toBe(
                'Please provide a valid email address.'
            );
        });

        test('rejects passwords shorter than eight characters without changing the original password hash', async () => {
            const { user, agent } = await createAndLoginUser(
                'shortpasswordtest'
            );

            const originalUser = await User.findById(user._id)
                .select('+passwordHash');

            expect(originalUser).not.toBeNull();

            const originalPasswordHash = originalUser.passwordHash;

            const response = await agent
                .put(`/api/users/${user._id}`)
                .send({
                    password: 'short'
                });

            expect(response.status).toBe(400);

            const unchangedUser = await User.findById(user._id)
                .select('+passwordHash');

            expect(unchangedUser).not.toBeNull();
            expect(unchangedUser.passwordHash).toBe(originalPasswordHash);
        });

        test('successfully updates an account and persists the changes', async () => {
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
            expect(response.body.message).toBe(
                'User updated successfully.'
            );

            expectSafeUser(response.body.user);

            const updatedUser = await User.findById(user._id);

            expect(updatedUser.displayName).toBe('Updated Test User');
            expect(updatedUser.email).toBe('updateduser@example.com');
        });

        test('rejects an update using an email address already owned by another user', async () => {
            const { user, agent } = await createAndLoginUser(
                'duplicateupdateowner'
            );

            await createAndLoginUser('duplicateupdatetarget');

            const response = await agent
                .put(`/api/users/${user._id}`)
                .send({
                    email: 'duplicateupdatetarget@example.com'
                });

            expect(response.status).toBe(409);
            expect(response.body.error).toBe(
                'Username or email already exists.'
            );

            const unchangedUser = await User.findById(user._id);

            expect(unchangedUser.email).toBe(
                'duplicateupdateowner@example.com'
            );
        });

        test('updates a password using a new hash without exposing it', async () => {
            const { user, agent } = await createAndLoginUser(
                'passwordupdatetest'
            );

            const response = await agent
                .put(`/api/users/${user._id}`)
                .send({
                    password: 'NewPassword123'
                });

            expect(response.status).toBe(200);
            expectSafeUser(response.body.user);

            const updatedUser = await User.findById(user._id)
                .select('+passwordHash');

            expect(updatedUser.passwordHash).toBeDefined();
            expect(updatedUser.passwordHash).not.toBe('NewPassword123');

            const newPasswordMatches = await bcrypt.compare(
                'NewPassword123',
                updatedUser.passwordHash
            );

            const oldPasswordMatches = await bcrypt.compare(
                'TestPassword123',
                updatedUser.passwordHash
            );

            expect(newPasswordMatches).toBe(true);
            expect(oldPasswordMatches).toBe(false);
        });
    });

    describe('DELETE /api/users/:id', () => {
        test('rejects requests from unauthenticated visitors', async () => {
            const { user } = await createAndLoginUser('deleteunauth');

            const response = await request(app).delete(
                `/api/users/${user._id}`
            );

            expect(response.status).toBe(401);
        });

        test('prevents a regular user from deleting another user', async () => {
            const { agent } = await createAndLoginUser('deleteblocked');

            const { user } = await createAndLoginUser('deletetarget');

            const response = await agent.delete(
                `/api/users/${user._id}`
            );

            expect(response.status).toBe(403);
            expect(response.body.error).toBe(
                'You cannot delete this user.'
            );

            const unchangedUser = await User.findById(user._id);

            expect(unchangedUser).not.toBeNull();
        });

        test('allows an administrator to delete another user', async () => {
            const { agent } = await createAndLoginUser(
                'deleteadmin',
                'admin'
            );

            const { user } = await createAndLoginUser('deleteadmintarget');

            const response = await agent.delete(
                `/api/users/${user._id}`
            );

            expect(response.status).toBe(200);
            expect(response.body.message).toBe(
                'User deleted successfully.'
            );

            const deletedUser = await User.findById(user._id);

            expect(deletedUser).toBeNull();
        });

        test('rejects invalid user IDs', async () => {
            const { agent } = await createAndLoginUser(
                'deleteinvalid',
                'admin'
            );

            const response = await agent.delete(
                '/api/users/not-an-object-id'
            );

            expect(response.status).toBe(400);
            expect(response.body.error).toBe('Invalid user ID.');
        });

        test('returns 404 when deleting a nonexistent user', async () => {
            const { agent } = await createAndLoginUser(
                'deletemissing',
                'admin'
            );

            const response = await agent.delete(
                '/api/users/507f1f77bcf86cd799439011'
            );

            expect(response.status).toBe(404);
            expect(response.body.error).toBe('User not found.');
        });

        test('successfully deletes an account and ends its session', async () => {
            const { user, agent } = await createAndLoginUser(
                'successfuldeletetest'
            );

            const response = await agent.delete(
                `/api/users/${user._id}`
            );

            expect(response.status).toBe(200);
            expect(response.body.message).toBe(
                'User deleted successfully.'
            );
            expect(response.body.redirect).toBe('/auth/login');

            const deletedUser = await User.findById(user._id);

            expect(deletedUser).toBeNull();

            const loginPageResponse = await agent.get('/auth/login');

            expect(loginPageResponse.status).toBe(200);
        });
    });
    describe('User Role Filtering and Keyword Search', () => {
  test('allows administrators to filter users by the user role', async () => {
    const { agent } = await createAndLoginUser('rolefilteradmin', 'admin');

    await createTestUser('rolefilteruser1', 'user');
    await createTestUser('rolefilteruser2', 'user');
    await createTestUser('rolefilteradmin2', 'admin');

    const response = await agent
      .get('/api/users')
      .query({ role: 'user' });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
    expect(
      response.body.data.every((user) => user.role.name === 'user')
    ).toBe(true);
  });

  test('allows administrators to filter users by the admin role', async () => {
    const { agent } = await createAndLoginUser('adminrolefilter1', 'admin');

    await createTestUser('adminrolefilter2', 'admin');
    await createTestUser('adminrolefilteruser', 'user');

    const response = await agent
      .get('/api/users')
      .query({ role: 'admin' });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
    expect(
      response.body.data.every((user) => user.role.name === 'admin')
    ).toBe(true);
  });

  test('accepts role filters without regard to letter case', async () => {
    const { agent } = await createAndLoginUser('casefilteradmin', 'admin');
    await createTestUser('casefilteruser', 'user');

    const response = await agent
      .get('/api/users')
      .query({ role: 'USER' });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].role.name).toBe('user');
  });

  test.each(['manager', ''])(
    'rejects an unsupported role filter: "%s"',
    async (role) => {
      const { agent } = await createAndLoginUser('invalidroleadmin', 'admin');

      const response = await agent
        .get('/api/users')
        .query({ role });

      expect(response.status).toBe(400);
    }
  );

  test('rejects repeated role query parameters', async () => {
    const { agent } = await createAndLoginUser('repeatedroleadmin', 'admin');

    const response = await agent.get('/api/users?role=user&role=admin');

    expect(response.status).toBe(400);
  });

  test('searches display name, username, and email', async () => {
    const { agent } = await createAndLoginUser('searchfieldsadmin', 'admin');
    const userRole = await getRoleByName('user');

    await createUser({
      displayName: 'Coastal Operations',
      username: 'coastaloperator',
      email: 'coastal.contact@example.com',
      password: 'TestPassword123',
      role: userRole._id
    });

    const displayNameResponse = await agent
      .get('/api/users')
      .query({ q: 'Coastal Operations' });

    const usernameResponse = await agent
      .get('/api/users')
      .query({ q: 'coastaloperator' });

    const emailResponse = await agent
      .get('/api/users')
      .query({ q: 'coastal.contact@example.com' });

    expect(displayNameResponse.status).toBe(200);
    expect(
      displayNameResponse.body.data.map((user) => user.username)
    ).toContain('coastaloperator');

    expect(usernameResponse.status).toBe(200);
    expect(
      usernameResponse.body.data.map((user) => user.username)
    ).toContain('coastaloperator');

    expect(emailResponse.status).toBe(200);
    expect(
      emailResponse.body.data.map((user) => user.username)
    ).toContain('coastaloperator');
  });

  test('performs keyword searches without regard to letter case', async () => {
    const { agent } = await createAndLoginUser('casesearchadmin', 'admin');
    const userRole = await getRoleByName('user');

    await createUser({
      displayName: 'Mountain Railway',
      username: 'mountainrail',
      email: 'mountain@example.com',
      password: 'TestPassword123',
      role: userRole._id
    });

    const response = await agent
      .get('/api/users')
      .query({ q: 'MOUNTAIN RAILWAY' });

    expect(response.status).toBe(200);
    expect(
      response.body.data.map((user) => user.username)
    ).toContain('mountainrail');
  });

  test('returns an empty result when no users match the search', async () => {
    const { agent } = await createAndLoginUser('nomatchsearchadmin', 'admin');

    const response = await agent
      .get('/api/users')
      .query({ q: 'NoMatchingUserExists12345' });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.meta.totalItems).toBe(0);
    expect(response.body.meta.totalPages).toBe(0);
  });

  test('rejects repeated keyword query parameters', async () => {
    const { agent } = await createAndLoginUser('repeatedsearchadmin', 'admin');

    const response = await agent.get('/api/users?q=first&q=second');

    expect(response.status).toBe(400);
  });

  test('rejects keyword searches longer than 100 characters', async () => {
    const { agent } = await createAndLoginUser('longsearchadmin', 'admin');

    const response = await agent
      .get('/api/users')
      .query({ q: 'a'.repeat(101) });

    expect(response.status).toBe(400);
  });

  test('combines role filtering, keyword searching, and pagination', async () => {
    const { agent } = await createAndLoginUser('combinedfilteradmin', 'admin');
    const userRole = await getRoleByName('user');
    const adminRole = await getRoleByName('admin');

    await createUser({
      displayName: 'Kizuna Search One',
      username: 'kizunasearchone',
      email: 'kizuna.one@example.com',
      password: 'TestPassword123',
      role: userRole._id
    });

    await createUser({
      displayName: 'Kizuna Search Two',
      username: 'kizunasearchtwo',
      email: 'kizuna.two@example.com',
      password: 'TestPassword123',
      role: userRole._id
    });

    await createUser({
      displayName: 'Kizuna Search Admin',
      username: 'kizunasearchadmin',
      email: 'kizuna.admin@example.com',
      password: 'TestPassword123',
      role: adminRole._id
    });

    const response = await agent
      .get('/api/users')
      .query({
        role: 'user',
        q: 'Kizuna Search',
        page: 2,
        limit: 1
      });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].role.name).toBe('user');
    expect(response.body.meta.page).toBe(2);
    expect(response.body.meta.limit).toBe(1);
    expect(response.body.meta.totalItems).toBe(2);
    expect(response.body.meta.totalPages).toBe(2);
  });

  test('keeps regular users restricted to their own account when filters are supplied', async () => {
    const { agent, user } = await createAndLoginUser('regularfilteruser', 'user');

    await createTestUser('anotherfilteruser', 'user');
    await createTestUser('anotherfilteradmin', 'admin');

    const response = await agent
      .get('/api/users')
      .query({
        role: 'admin',
        q: 'anotherfilteradmin'
      });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0]._id).toBe(user._id.toString());
    expect(response.body.data[0].username).toBe('regularfilteruser');
  });
  test('treats regex-special characters in keyword searches literally', async () => {
    const { agent } = await createAndLoginUser('regexsearchadmin', 'admin');
    const userRole = await getRoleByName('user');

    await createUser({
      displayName: 'Railway [Express]',
      username: 'literalregexuser',
      email: 'literalregex@example.com',
      password: 'TestPassword123',
      role: userRole._id
    });

    const response = await agent
      .get('/api/users')
      .query({ q: '[Express]' });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].username).toBe('literalregexuser');
  });

  test('returns correct empty pagination metadata when a role has no matching users', async () => {
    const { agent } = await createAndLoginUser('emptyroleadmin', 'admin');

    const response = await agent
      .get('/api/users')
      .query({ role: 'user' });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.meta).toEqual({
      page: 1,
      limit: 10,
      totalItems: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false
    });
  });
});
});
