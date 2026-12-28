export class PostgrestPaginationError extends Error {
  constructor(message, status = 502, code = undefined) {
    super(message);
    this.name = 'PostgrestPaginationError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Fetch every visible PostgREST row using Range only (never combine an offset
 * Range with a query-string limit). Prefer exact counts so exact page-size
 * tables do not trigger an unnecessary request beyond the final row.
 */
export async function fetchAllPostgrestRows(url, headers, pageSize = 1000, fetchImpl = fetch) {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new PostgrestPaginationError('Tamaño de página inválido.', 500);
  }

  const rows = [];
  let offset = 0;
  let expectedTotal = null;
  let pageCount = 0;

  while (expectedTotal === null || offset < expectedTotal) {
    if (++pageCount > 10000) {
      throw new PostgrestPaginationError('Se detuvo la paginación por superar el límite de seguridad.', 502);
    }

    const response = await fetchImpl(url, {
      headers: {
        ...headers,
        Prefer: 'count=exact',
        Range: `${offset}-${offset + pageSize - 1}`,
        'Range-Unit': 'items',
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      const raw = await response.text().catch(() => '');
      let detail = null;
      try { detail = raw ? JSON.parse(raw) : null; } catch { /* retain raw response below */ }
      const message = detail?.message || detail?.details || raw || `HTTP ${response.status} al consultar PostgREST.`;
      throw new PostgrestPaginationError(message, response.status, detail?.code);
    }

    let batch;
    try {
      batch = await response.json();
    } catch {
      throw new PostgrestPaginationError('PostgREST devolvió una respuesta JSON inválida.', 502);
    }
    if (!Array.isArray(batch)) {
      throw new PostgrestPaginationError('PostgREST devolvió un formato distinto de una lista de registros.', 502);
    }

    const contentRange = response.headers.get('content-range') || '';
    const totalMatch = contentRange.match(/\/(\d+|\*)$/);
    if (totalMatch && totalMatch[1] !== '*') {
      const reportedTotal = Number(totalMatch[1]);
      if (expectedTotal !== null && expectedTotal !== reportedTotal) {
        throw new PostgrestPaginationError('El total de registros cambió durante la paginación; vuelve a consultar para evitar datos incompletos.', 409);
      }
      expectedTotal = reportedTotal;
    }

    rows.push(...batch);

    if (expectedTotal !== null) {
      if (rows.length > expectedTotal) {
        throw new PostgrestPaginationError('PostgREST devolvió más registros que el total informado.', 502);
      }
      if (rows.length === expectedTotal) break;
      if (batch.length === 0) {
        throw new PostgrestPaginationError('La paginación terminó antes de recuperar todos los registros informados por PostgREST.', 502);
      }
    } else {
      if (batch.length < pageSize) break;
      if (batch.length === 0) break;
    }

    if (batch.length === 0) break;
    offset += batch.length;
  }

  if (expectedTotal !== null && rows.length !== expectedTotal) {
    throw new PostgrestPaginationError(`Lectura incompleta: se recibieron ${rows.length} de ${expectedTotal} registros.`, 502);
  }
  return rows;
}
