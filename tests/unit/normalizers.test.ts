import { describe, expect, it } from 'vitest';
import {
  classifyObligatoriaEtapa,
  classifyPostObligatoriaEtapa,
  extractCentreEtapes,
  normalizeCentreCode,
  normalizeCentreRow,
  normalizeCourse,
  normalizeMunicipiCode,
  normalizeObligatoriaRow,
  normalizePostObligatoriaRow,
  parseCataloniaCoords,
  parseNonNegativeInt,
  sanitizeWebUrl
} from '../../src/domain/normalizers.js';

describe('domain normalizer helpers', () => {
  it('normalizes courses, center codes, municipality codes, and integers', () => {
    expect(normalizeCourse('2026-2027')).toBe('2026/2027');
    expect(normalizeCourse('2026/2027')).toBe('2026/2027');
    expect(normalizeCourse('2026 - 2027')).toBe('2026/2027');
    expect(normalizeCourse('custom')).toBe('custom');
    expect(normalizeCourse(undefined)).toBe('2026/2027');

    expect(normalizeCentreCode('8005771')).toBe('08005771');
    expect(normalizeCentreCode('0800-5771')).toBe('08005771');
    expect(normalizeCentreCode('123456789')).toBeNull();
    expect(normalizeCentreCode('')).toBeNull();

    expect(normalizeMunicipiCode('08019')).toBe('08019');
    expect(normalizeMunicipiCode('080193')).toBeNull();
    expect(normalizeMunicipiCode(null)).toBeNull();

    expect(parseNonNegativeInt('36')).toBe(36);
    expect(parseNonNegativeInt('12.6')).toBe(13);
    expect(parseNonNegativeInt('-5')).toBe(0);
    expect(parseNonNegativeInt('abc')).toBe(0);
  });

  it('validates Catalonia coordinates and sanitizes URLs', () => {
    expect(parseCataloniaCoords('2.161546', '41.3922')).toEqual({ lat: 41.3922, lon: 2.161546 });
    expect(parseCataloniaCoords('2161546', '413922')).toEqual({ lat: null, lon: null });
    expect(parseCataloniaCoords('', '41.3922')).toEqual({ lat: null, lon: null });
    expect(parseCataloniaCoords('-3.703', '40.416')).toEqual({ lat: null, lon: null });

    expect(sanitizeWebUrl('https://example.cat')).toBe('https://example.cat/');
    expect(sanitizeWebUrl('http://escolashalom.com')).toBe('http://escolashalom.com/');
    expect(sanitizeWebUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeWebUrl('not a url')).toBeNull();
    expect(sanitizeWebUrl('')).toBeNull();
  });
});

describe('stage classification and row normalizers', () => {
  it('extracts deduplicated stages and ignores corrupted geo_1 in kvmv-ahh4', () => {
    const row = {
      curs: '2026/2027',
      codi_centre: '8005771',
      denominaci_completa: 'Sagrat Cor-Esclaves',
      codi_naturalesa: '2',
      nom_naturalesa: 'Privat',
      codi_titularitat: '22',
      nom_titularitat: 'Fundacions',
      adre_a: 'rbla. de Catalunya, 83',
      codi_postal: '08008',
      tel_fon: '932152522',
      codi_comarca: '13',
      nom_comarca: 'Barcelonès',
      codi_municipi: '08019',
      codi_municipi_6: '080193',
      nom_municipi: 'Barcelona',
      codi_districte_municipal: '02',
      nom_dm: 'Eixample',
      coordenades_geo_x: '2.161546',
      coordenades_geo_y: '41.3922',
      geo_1: { type: 'Point', coordinates: [2161546, 413922] },
      url: 'http://escolashalom.com',
      einf1c: 'EINF1C',
      einf2c: 'EINF2C',
      epri: 'EPRI',
      eso: 'ESO',
      batx: 'BATX',
      muse: 'MUSE',
      dane: 'DANE',
      estr: 'ESTR'
    };

    expect(extractCentreEtapes(row)).toEqual(['einf1c', 'einf2c', 'epri', 'eso', 'batx', 'arts', 'altres']);

    const centre = normalizeCentreRow(row);
    expect(centre).not.toBeNull();
    expect(centre?.codiCentre).toBe('08005771');
    expect(centre?.naturalesa).toBe('privat');
    expect(centre?.lat).toBe(41.3922);
    expect(centre?.lon).toBe(2.161546);
    expect(centre?.codiDistricte).toBe('02');
    expect(centre?.nomDistricte).toBe('Eixample');

    const publicNoDistrict = normalizeCentreRow({
      codi_centre: '08000013',
      denominaci_completa: 'Castro  de  la   Peña',
      codi_naturalesa: '1',
      nom_naturalesa: 'Públic',
      codi_districte_municipal: '00',
      nom_dm: 'Ignorat'
    });
    expect(publicNoDistrict?.denominacioCompleta).toBe('Castro de la Peña');
    expect(publicNoDistrict?.naturalesa).toBe('public');
    expect(publicNoDistrict?.codiDistricte).toBeNull();
    expect(publicNoDistrict?.nomDistricte).toBeNull();
    expect(normalizeCentreRow({ codi_centre: '08000013' })).toBeNull();
  });

  it('classifies compulsory and post-compulsory stages accurately', () => {
    expect(classifyObligatoriaEtapa('Educació infantil: Parvulari', '1')).toBe('i3');
    expect(classifyObligatoriaEtapa('Educació infantil: Parvulari', '2')).toBe('infantil');
    expect(classifyObligatoriaEtapa('Educació primària', '3')).toBe('primaria');
    expect(classifyObligatoriaEtapa('Educació secundària obligatòria', '1')).toBe('eso');

    expect(classifyPostObligatoriaEtapa('Batxillerat - 2026-2027')).toBe('batxillerat');
    expect(classifyPostObligatoriaEtapa('CFPM - 2026-2027')).toBe('cfpm');
    expect(classifyPostObligatoriaEtapa('CFPS - 2026-2027')).toBe('cfps');
    expect(classifyPostObligatoriaEtapa('CFPB - 2026-2027')).toBe('cfpb');
    expect(classifyPostObligatoriaEtapa('PFI - 2026-2027')).toBe('pfi');
    expect(classifyPostObligatoriaEtapa('CFAM - 2026-2027')).toBe('arts');
    expect(classifyPostObligatoriaEtapa('CFAS - 2026-2027')).toBe('arts');
    expect(classifyPostObligatoriaEtapa('Altres')).toBe('cfpm');
  });

  it('normalizes 99md-r3rq hyphen course and wjaf-jxmt assginacions_1a_peticio typo', () => {
    const oblig = normalizeObligatoriaRow({
      curs: '2026-2027',
      codi_centre: '08000013',
      codi_comarca: '11',
      codi_municipi_5: '08001',
      nom_ensenyament: 'Educació infantil: Parvulari',
      nivell: '1',
      oferta_inicial_grups: '2',
      oferta_inicial_places: '36',
      places_ofertades_a_la: '36',
      assignacions: '33',
      assignacions_1a_peticio: '32',
      assignacions_altres_peticions: '1'
    });
    expect(oblig).toMatchObject({
      curs: '2026/2027',
      origin: 'obligatoria',
      etapa: 'i3',
      placesOfertades: 36,
      assignacions1aOpcio: 32,
      codiMunicipi: '08001'
    });
    expect(normalizeObligatoriaRow({ codi_centre: '08000013' })).toBeNull();

    const postTypo = normalizePostObligatoriaRow({
      curs: '2026/2027',
      codi_centre: '08001443',
      codi_comarca: '13',
      codi_municipi_5: '08015',
      convocatoria: 'CFPS - 2026-2027 - Cicles de formació professional de grau superior',
      nom_ensenyament: 'Documentació i administració sanitària',
      r_gim: 'Diürn',
      torn: 'Tarda',
      nivell: '1',
      nombre_grups: '2',
      nombre_places: '62',
      places_ofertades_a_la: '61',
      assignacions: '62',
      assginacions_1a_peticio: '26',
      assignacions_altres_peticions: '36',
      assignacions_2a_volta_: '29'
    });
    expect(postTypo).toMatchObject({
      curs: '2026/2027',
      origin: 'post_obligatoria',
      etapa: 'cfps',
      assignacions1aOpcio: 26,
      assignacions2aVolta: 29
    });

    const postFallback = normalizePostObligatoriaRow({
      curs: '2026/2027',
      codi_centre: '08001443',
      convocatoria: 'Batxillerat - 2026-2027',
      nom_ensenyament: 'Humanitats',
      nombre_places: '30',
      places_ofertades_a_la: '30',
      assignacions: '20',
      assignacions_1a_peticio: '18'
    });
    expect(postFallback?.assignacions1aOpcio).toBe(18);
    expect(normalizePostObligatoriaRow({ nom_ensenyament: 'Missing code' })).toBeNull();
  });
});
