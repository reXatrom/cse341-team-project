
import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';

describe('W06 Feature Set 1 - Trips Pagination and Search', () => {
    test('returns default pagination metadata', async () => {
        const response = await request(app).get('/api/trips');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(6);
        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 6,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false
        });
    });

    test('returns trips sorted alphabetically by name', async () => {
        const response = await request(app).get('/api/trips');

        expect(response.status).toBe(200);

        const names = response.body.data.map((trip) => trip.name);
        const sortedNames = [...names].sort((a, b) =>
            a.localeCompare(b, 'en')
        );

        expect(names).toEqual(sortedNames);
    });

    test('returns consistent results across paginated requests', async () => {
        const firstPage = await request(app)
            .get('/api/trips?page=1&limit=3');

        const secondPage = await request(app)
            .get('/api/trips?page=2&limit=3');

        expect(firstPage.status).toBe(200);
        expect(secondPage.status).toBe(200);

        expect(firstPage.body.data).toHaveLength(3);
        expect(secondPage.body.data).toHaveLength(3);

        expect(firstPage.body.pagination.hasNextPage).toBe(true);
        expect(secondPage.body.pagination.hasPreviousPage).toBe(true);

        const allIds = [
            ...firstPage.body.data.map((trip) => trip.id),
            ...secondPage.body.data.map((trip) => trip.id)
        ];

        expect(new Set(allIds).size).toBe(6);
    });

    test('returns an empty array beyond the final page', async () => {
        const response = await request(app)
            .get('/api/trips?page=10&limit=2');

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual([]);
        expect(response.body.pagination.totalItems).toBe(6);
        expect(response.body.pagination.totalPages).toBe(3);
        expect(response.body.pagination.hasNextPage).toBe(false);
    });

    test.each([
        ['page', '0'],
        ['page', '-2'],
        ['page', 'abc'],
        ['page', '1.5'],
        ['limit', '0'],
        ['limit', '-3'],
        ['limit', 'abc'],
        ['limit', '2.5'],
        ['limit', '51']
    ])('rejects invalid %s value %s', async (parameter, value) => {
        const response = await request(app)
            .get('/api/trips')
            .query({ [parameter]: value });

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty('error');
    });

    test('filters trips by region and returns correct metadata', async () => {
        const response = await request(app)
            .get('/api/trips?region=central');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(2);
        expect(
            response.body.data.every((trip) => trip.region === 'central')
        ).toBe(true);

        expect(response.body.pagination.totalItems).toBe(2);
        expect(response.body.filters.region).toBe('central');
    });

    test('filters trips by season and returns correct metadata', async () => {
        const response = await request(app)
            .get('/api/trips?season=autumn');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(3);
        expect(
            response.body.data.every(
                (trip) => trip.bestSeason === 'autumn'
            )
        ).toBe(true);

        expect(response.body.filters.season).toBe('autumn');
    });

    test('searches trip names without case sensitivity', async () => {
        const response = await request(app)
            .get('/api/trips?q=ALPINE');

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].id).toBe('alpine-panorama');
    });

    test('searches trip descriptions without case sensitivity', async () => {
        const response = await request(app)
            .get('/api/trips')
            .query({ q: 'CHERRY BLOSSOM' });

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].id).toBe('sakura-valley');
    });

    test('treats regular expression characters as literal search text', async () => {
        const response = await request(app)
            .get('/api/trips')
            .query({ q: '.*' });

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual([]);
        expect(response.body.pagination.totalItems).toBe(0);
    });

    test('trims whitespace from keyword searches', async () => {
        const response = await request(app)
            .get('/api/trips')
            .query({ q: '  alpine  ' });

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].id).toBe('alpine-panorama');
        expect(response.body.filters.q).toBe('alpine');
    });

    test('combines region, season and keyword filters', async () => {
        const response = await request(app)
            .get('/api/trips')
            .query({
                region: 'central',
                season: 'autumn',
                q: 'gorge'
            });

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].id).toBe('gorge-explorer');
        expect(response.body.pagination.totalItems).toBe(1);
    });

    test('applies filtering before pagination', async () => {
        const response = await request(app)
            .get('/api/trips')
            .query({
                region: 'central',
                page: 2,
                limit: 1
            });

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(1);
        expect(response.body.data[0].region).toBe('central');
        expect(response.body.pagination.totalItems).toBe(2);
        expect(response.body.pagination.totalPages).toBe(2);
    });

    test('returns empty results when no trips match', async () => {
        const response = await request(app)
            .get('/api/trips')
            .query({
                region: 'northern',
                season: 'winter'
            });

        expect(response.status).toBe(200);
        expect(response.body.data).toEqual([]);
        expect(response.body.pagination.totalItems).toBe(0);
        expect(response.body.pagination.totalPages).toBe(0);
    });

    test.each([
        ['region', 'invalid-region'],
        ['season', 'invalid-season']
    ])('rejects invalid %s filters', async (parameter, value) => {
        const response = await request(app)
            .get('/api/trips')
            .query({ [parameter]: value });

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty('error');
    });

    test('rejects keyword searches longer than 100 characters', async () => {
        const response = await request(app)
            .get('/api/trips')
            .query({ q: 'a'.repeat(101) });

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty('error');
    });

    test('rejects array values for keyword searches', async () => {
        const response = await request(app)
            .get('/api/trips')
            .query({ q: ['alpine', 'gorge'] });

        expect(response.status).toBe(400);
        expect(response.body).toHaveProperty('error');
    });
});
