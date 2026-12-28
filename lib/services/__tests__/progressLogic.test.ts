import {
  calculateMasteryLevel,
  endOfToday,
  sessionSeconds,
  streakFromDates,
} from '../progressLogic';


describe('streakFromDates', () => {
  const now = new Date(2026, 2, 11, 12);
  const day = (n: number, h = 12) => new Date(2026, 2, 11 - n, h);

  it('cuenta los días seguidos hasta hoy', () => {
    expect(streakFromDates([day(0), day(1), day(2)], now)).toBe(3);
  });
  it('varias sesiones el mismo día cuentan una vez', () => {
    expect(streakFromDates([day(0, 9), day(0, 20), day(1)], now)).toBe(2);
  });
  it('si hoy aún no ha estudiado, sigue viva la de ayer', () => {
    expect(streakFromDates([day(1), day(2)], now)).toBe(2);
  });
  it('un día en blanco la corta', () => {
    expect(streakFromDates([day(0), day(2), day(3)], now)).toBe(1);
    expect(streakFromDates([day(2), day(3)], now)).toBe(0);
    expect(streakFromDates([], now)).toBe(0);
  });
  it('un día sin conexión subido tarde vuelve a unir la racha', () => {
    const online = [day(0), day(2)];
    expect(streakFromDates(online, now)).toBe(1);
    expect(streakFromDates([...online, day(1)], now)).toBe(3);
  });
  it('usa el día local: 23:50 y 00:10 son días distintos', () => {
    expect(streakFromDates([new Date(2026, 2, 10, 23, 50), new Date(2026, 2, 11, 0, 10)], now)).toBe(2);
  });
});

describe('sessionSeconds y endOfToday', () => {
  it('limita el tiempo por respuesta si la app se queda abierta', () => {
    expect(sessionSeconds(0, 60_000, 10)).toBe(60);
    expect(sessionSeconds(0, 3 * 3600_000, 5)).toBe(600);
  });
  it('endOfToday es el último instante del día local', () => {
    expect(new Date(endOfToday(new Date(2026, 2, 11, 0, 5))).getDate()).toBe(11);
    expect(endOfToday(new Date(2026, 2, 11)) + 1).toBe(new Date(2026, 2, 12).getTime());
  });
});

describe('calculateMasteryLevel (términos FSRS: reps + stability)', () => {
  it('reps 0 -> nivel 0 (nueva), sea cual sea la stability', () => {
    expect(calculateMasteryLevel(0, 0)).toBe(0);
    expect(calculateMasteryLevel(0, 100)).toBe(0);
  });

  it('stability < 7 -> nivel 1 (aprendiendo)', () => {
    expect(calculateMasteryLevel(1, 2.3)).toBe(1); // primer "good" real de FSRS
    expect(calculateMasteryLevel(2, 6.9)).toBe(1);
  });

  it('7 <= stability < 30 -> nivel 2 (repasando)', () => {
    expect(calculateMasteryLevel(2, 7)).toBe(2);
    expect(calculateMasteryLevel(3, 29.9)).toBe(2);
  });

  it('stability >= 30 -> nivel 3 (dominada)', () => {
    expect(calculateMasteryLevel(4, 30)).toBe(3);
    expect(calculateMasteryLevel(5, 365)).toBe(3);
  });
});

describe('localDateString / localYesterdayString', () => {
  const { localDateString, localYesterdayString } = require('../progressLogic');

  it('usa la fecha local, no la UTC', () => {
    // 00:30 hora local del 19 de diciembre: en UTC+1 aún es día 18.
    const d = new Date(2026, 11, 19, 0, 30);
    expect(localDateString(d)).toBe('2026-12-19');
  });

  it('rellena mes y día con cero', () => {
    expect(localDateString(new Date(2026, 0, 5, 12))).toBe('2026-01-05');
  });

  it('el día anterior cruza meses y años', () => {
    expect(localYesterdayString(new Date(2026, 0, 1, 9))).toBe('2025-12-31');
    expect(localYesterdayString(new Date(2026, 2, 1, 9))).toBe('2026-02-28');
  });

  it('el día anterior es correcto el día del cambio de hora (23h)', () => {
    // 29 mar 2026: en España ese día dura 23h; restar 24h desde las 00:30
    // del 30 caería en el 28. Restar un día de calendario no.
    expect(localYesterdayString(new Date(2026, 2, 30, 0, 30))).toBe('2026-03-29');
  });
});

describe('fusión del progreso y racha visible', () => {
  const { remoteProgressWins, latestDateString, visibleStreak } = require('../progressLogic');
  const at = (last_review: number | null, last_reviewed_at: number | null = null) => ({ last_review, last_reviewed_at });

  it('manda el repaso más reciente; en empate, el servidor', () => {
    expect(remoteProgressWins(at(100), at(200))).toBe(true);
    expect(remoteProgressWins(at(200), at(100))).toBe(false);
    expect(remoteProgressWins(at(100), at(100))).toBe(true);
    expect(remoteProgressWins(at(null, 50), at(null))).toBe(false);
    expect(remoteProgressWins(at(null), at(null))).toBe(true);
  });

  it('latestDateString ignora los vacíos', () => {
    expect(latestDateString(null, null)).toBeNull();
    expect(latestDateString('2026-12-27', null)).toBe('2026-12-27');
    expect(latestDateString('2025-12-31', '2026-01-01')).toBe('2026-01-01');
  });

  it('la racha se ve si estudió hoy o ayer, y 0 si la perdió', () => {
    const now = new Date(2026, 11, 28, 9);
    expect(visibleStreak(5, '2026-12-28', now)).toBe(5);
    expect(visibleStreak(5, '2026-12-27', now)).toBe(5);
    expect(visibleStreak(5, '2026-12-26', now)).toBe(0);
    expect(visibleStreak(5, null, now)).toBe(0);
  });
});
