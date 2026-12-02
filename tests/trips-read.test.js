
import { describe, expect, test } from 'vitest';
import request from 'supertest';
import app from '../app.js';

describe('W06 Feature Set 1 - Trips API Read Tests', () => {
    test('GET /api/trips returns all six seeded trips', async () => {
        const response = await request(app).get('/api/trips');

        expect(response.status).toBe(200);
        expect(response.body.data).toBeInstanceOf(Array);
        expect(response.body.data).toHaveLength(6);

        const tripIds = response.body.data.map((trip) => trip.id);

        expect(tripIds).toContain('alpine-panorama');
        expect(new Set(tripIds).size).toBe(6);
    });

    test('GET /api/trips returns correct seeded trip fields', async () => {
        const response = await request(app).get('/api/trips');

        expect(response.status).toBe(200);

        const trip = response.body.data.find(
            (item) => item.id === 'alpine-panorama'
        );

        expect(trip).toBeDefined();

        expect(trip).toEqual(
            expect.objectContaining({
                id: 'alpine-panorama',
                name: 'Alpine Panorama Express',
                region: 'central',
                bestSeason: 'autumn',
                startStation: 'nagoya',
                endStation: 'toyama',
                duration: '4.5 hours',
                distance: 180
            })
        );

        expect(typeof trip.description).toBe('string');
        expect(trip.description.length).toBeGreaterThan(0);

        expect(trip.highlights).toBeInstanceOf(Array);
        expect(trip.highlights).toContain('Mount Tateyama views');

        expect(trip.operatingMonths).toBeInstanceOf(Array);
        expect(trip.operatingMonths).toContain(4);

        expect(trip.imageUrl).toBe(
            '/images/routes/alpine-panorama.png'
        );
    });

    test('GET /api/trips returns pagination and filter metadata', async () => {
        const response = await request(app).get('/api/trips');

        expect(response.status).toBe(200);

        expect(response.body.pagination).toEqual({
            page: 1,
            limit: 10,
            totalItems: 6,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false
        });

        expect(response.body.filters).toEqual({
            region: null,
            season: null,
            q: null
        });
    });

    test('GET /api/trips/:id returns the correct seeded trip', async () => {
        const response = await request(app)
            .get('/api/trips/alpine-panorama');

        expect(response.status).toBe(200);

        expect(response.body).toEqual(
            expect.objectContaining({
                id: 'alpine-panorama',
                name: 'Alpine Panorama Express',
                region: 'central',
                bestSeason: 'autumn',
                startStation: 'nagoya',
                endStation: 'toyama',
                duration: '4.5 hours',
                distance: 180
            })
        );

        expect(response.body.highlights).toContain(
            'Mount Tateyama views'
        );

        expect(response.body.operatingMonths).toContain(4);
    });

    test('GET /api/trips/:id returns 404 for a missing trip', async () => {
        const response = await request(app)
            .get('/api/trips/nonexistent-trip');

        expect(response.status).toBe(404);

        expect(response.body).toEqual({
            error: 'Trip not found'
        });
    });
});
