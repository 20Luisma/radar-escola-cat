import { describe, expect, it } from 'vitest';
import {
  parseBboxString,
  parseCentreFilterParams,
  parseCentreFilterRecord
} from '../../src/interfaces/http/queryParser.js';

describe('queryParser', () => {
  it('parses valid WGS84 bounding boxes and rejects malformed ones', () => {
    expect(parseBboxString('1.9,41.3,2.3,41.5')).toEqual([1.9, 41.3, 2.3, 41.5]);
    expect(parseBboxString('2.3,41.3,1.9,41.5')).toBeNull();
    expect(parseBboxString('1.9,41.5,2.3,41.3')).toBeNull();
    expect(parseBboxString('1.9,41.3,2.3')).toBeNull();
    expect(parseBboxString('1.9,41.3,abc,41.5')).toBeNull();
    expect(parseBboxString('-181,41.3,2.3,41.5')).toBeNull();
  });

  it('parses valid URLSearchParams into typed CentreFilter', () => {
    const params = new URLSearchParams({
      comarca: '13',
      municipi: 'Barcelona',
      districte: 'Eixample',
      naturalesa: 'PRIVAT',
      etapa: 'i3',
      nivell: '1',
      demanda: 'alta',
      q: 'Sagrat Cor',
      bbox: '2.1,41.3,2.2,41.5',
      offset: '0',
      limit: '25'
    });
    const result = parseCentreFilterParams(params);
    expect(result).toEqual({
      ok: true,
      filter: {
        comarca: '13',
        municipi: 'Barcelona',
        districte: 'Eixample',
        naturalesa: 'privat',
        etapa: 'i3',
        nivell: '1',
        demanda: 'alta',
        q: 'Sagrat Cor',
        bbox: [2.1, 41.3, 2.2, 41.5],
        offset: 0,
        limit: 25
      }
    });
  });

  it('rejects invalid enums, bbox, pagination bounds, and oversized text fields', () => {
    expect(parseCentreFilterParams(new URLSearchParams({ naturalesa: 'concertat' }))).toMatchObject({
      ok: false,
      field: 'naturalesa'
    });
    expect(parseCentreFilterParams(new URLSearchParams({ etapa: 'universitat' }))).toMatchObject({
      ok: false,
      field: 'etapa'
    });
    expect(parseCentreFilterParams(new URLSearchParams({ demanda: 'extrema' }))).toMatchObject({
      ok: false,
      field: 'demanda'
    });
    expect(parseCentreFilterParams(new URLSearchParams({ bbox: 'bad' }))).toMatchObject({
      ok: false,
      field: 'bbox'
    });
    expect(parseCentreFilterParams(new URLSearchParams({ offset: '-1' }))).toMatchObject({
      ok: false,
      field: 'offset'
    });
    expect(parseCentreFilterParams(new URLSearchParams({ limit: '501' }))).toMatchObject({
      ok: false,
      field: 'limit'
    });
    expect(parseCentreFilterParams(new URLSearchParams({ limit: '12.5' }))).toMatchObject({
      ok: false,
      field: 'limit'
    });
    expect(parseCentreFilterParams(new URLSearchParams({ q: 'a'.repeat(121) }))).toMatchObject({
      ok: false,
      field: 'q'
    });
  });

  it('supports MCP record objects including array bbox and rejects non-primitive fields', () => {
    expect(parseCentreFilterParams(new URLSearchParams({ onlyWithOffer: 'true' }))).toEqual({
      ok: true,
      filter: { onlyWithOffer: true }
    });
    expect(parseCentreFilterParams(new URLSearchParams({ onlyWithOffer: 'false' }))).toEqual({
      ok: true,
      filter: { onlyWithOffer: false }
    });
    expect(parseCentreFilterParams(new URLSearchParams({ onlyWithOffer: 'maybe' }))).toMatchObject({
      ok: false,
      field: 'onlyWithOffer'
    });
    expect(
      parseCentreFilterRecord({
        municipi: 'Barcelona',
        limit: 10,
        onlyWithOffer: true,
        bbox: [2.1, 41.3, 2.2, 41.5],
        districte: undefined
      })
    ).toEqual({
      ok: true,
      filter: {
        municipi: 'Barcelona',
        limit: 10,
        onlyWithOffer: true,
        bbox: [2.1, 41.3, 2.2, 41.5]
      }
    });

    expect(parseCentreFilterRecord({ municipi: { nested: true } })).toMatchObject({
      ok: false,
      field: 'municipi'
    });
  });
});
