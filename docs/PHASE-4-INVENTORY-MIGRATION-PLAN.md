# Fase 4 — Plan de migración y conciliación de inventario

Estado: PREPARACIÓN Y ANÁLISIS; NO IMPORTADO (3 de diciembre de 2026).

## Límites respetados
Este documento y el análisis del Excel no escriben en la aplicación, GitHub solo recibe documentación, no se conecta Supabase, no se aplica SQL, no se modifica el inventario del navegador, no se hace despliegue y no se toca Vicetagram. El archivo fuente permanece intacto.

## Fuente analizada
Archivo: `Stock_WMS_Ranchillo_Insumos_2026-12-03 (2).xlsx`
Hoja: `Stock_Insumos`
Tamaño lógico: 356 filas × 19 columnas (1 encabezado + 355 filas de datos).

### Resumen cuantitativo de la lectura
- Filas de datos: 355.
- Valores distintos de Código SKU incluyendo el literal `SIN CODIGO`: 148.
- Códigos SKU identificados como `SIN CODIGO`: 7 filas (7 descripciones de artículo distintas); no son un SKU válido.
- Almacén: 355 filas en `INSUMOS`; el archivo no contiene filas de `and insumos`.
- Stock físico total: 5.449.764 unidades.
- Stock Reserva total: 3.348.300 unidades.
- Comprometido total: 0 unidades.
- Disponible total: 2.101.464 unidades.
- La suma por fila cumple `Disponible = Stock Físico - Stock Reserva` en las 355 filas; no se detectaron negativos en esos cuatro campos.
- SSCC / LPN: vacío en las 355 filas; el archivo no aporta identificadores SSCC.
- Ubicaciones: 203 valores distintos; hay 10 filas con `0-0-0`, que incumple la regla operativa de pasillo, columna y nivel mayores que cero.
- Lote: 135 valores distintos; el valor `-` aparece como marcador en 83 filas y no debe importarse como código real de lote sin decisión operativa.

Los totales son una lectura del archivo fuente y no representan existencias confirmadas físicamente ni datos ya migrados.

## Hallazgos de duplicidad y conciliación
La clave candidata `SKU + lote + ubicación + almacén` tiene cuatro grupos repetidos:
1. `8012003 / M23522 / 0-0-0 / INSUMOS`: 2 filas idénticas, ambas con cero unidades. La ubicación es inválida; no consolidar hasta decidir si se conserva como registro maestro sin saldo o se corrige.
2. `8012010 / - / 10-2-5 / INSUMOS`: 500 + 100 unidades; misma descripción y demás atributos de clave. Candidato a consolidación de 600 unidades, sujeto a validar el significado de lote `-` y mantener referencia a ambas filas de origen.
3. `8012013 / - / 3-5-6 / INSUMOS`: 750 + 750 unidades; misma descripción y demás atributos de clave. Candidato a consolidación de 1.500 unidades, sujeto a validar el marcador de lote y conservar ambas filas de origen.
4. `SIN CODIGO / PLT19 / 14-3-1 / INSUMOS`: 4 filas con cuatro descripciones diferentes (ETI VITRINA MAASDAM HUILCO; ETI BUTTERKASE TROZO 200G HUILCO; ETI VITRINA BUTTERKASE HUILCO; ETI VITRINA GOUDA HUILCO). No fusionar. Cada artículo requiere asignación/cotejo de código por una persona autorizada.

Además, hay tres pares de filas que son duplicados exactos de identidad/descripción, pero sus cantidades no son iguales en todos los casos. Nunca descartar filas repetidas automáticamente: la consolidación de los dos candidatos con cantidades positivas debe sumar unidades y reservas, preservar los pesos y guardar las filas de origen. La fila duplicada de cero unidades debe quedar en cuarentena de conciliación por ubicación inválida.

Otros registros `SIN CODIGO`:
- ETI GOUDA LA VAQUITA — lote PLT16 — ubicación 14-4-5 — 30.800 unidades, 30.800 reservadas.
- ETI MANTECOSO LAM. 500G TOTTUS — lote PLT18 — ubicación 14-4-3 — 85.000 unidades, 85.000 reservadas.
- Chanquito Barra — lote PLT03 — ubicación 14-3-4 — 76.000 unidades, 76.000 reservadas.
Junto con los cuatro productos del grupo PLT19, suman siete filas sin código. No inventar códigos ni agrupar por descripción aproximada.

## Mapeo de campos al modelo objetivo
| Excel fuente | Modelo destino | Tratamiento |
|---|---|---|
| Código SKU | products.sku | Texto; preservar ceros iniciales; `SIN CODIGO` va a cuarentena, no al catálogo definitivo |
| Descripción Insumo | products.description | Conservar literalmente; no es clave de identidad |
| Bodega | warehouses.code | Solo `INSUMOS` aparece en el archivo |
| Ubicación (P-C-N) | locations | Parsear tres enteros positivos; `0-0-0` queda rechazado |
| Lote | lots.lot_code | `-` debe mapearse a lote no informado solo con aprobación; no crear lote real llamado guion |
| Stock Físico | inventory_balances.total_units | Decimal no negativo |
| Stock Reserva | inventory_balances.reserved_units / stock_reservations | Requiere identificar referencia/orden de reserva; no basta un total agregado para reconstruir reservas individuales |
| Disponible | Derivado | Recalcular como total menos reservado; comparar con valor fuente |
| SSCC / LPN | license_plates.sscc | Sin datos de SSCC en el archivo |
| Vencimiento | lots.expires_on | Nulo cuando la celda está vacía |
| Últ. Ingreso | lots.received_on | Fecha de recepción si formato y significado se validan |
| Stock físico/pesos y otros campos | balances / producto / datos de importación | No descartar columnas no mapeadas; preservar el original en staging |
| Familia, U.M., Zona, Proveedor, Estado, Supervisor, Destino Autorizado | staging / extensiones de catálogo | Definir destino funcional antes de eliminar cualquier dato |

## Procedimiento de migración seguro
1. Congelar una copia inmutable del archivo de entrada y calcular hash SHA-256, tamaño, fecha y nombre.
2. Cargar primero a una tabla de staging aislada, conservando hoja, número de fila, encabezados y valores originales como JSON.
3. Ejecutar validación de estructura y tipos; no convertir SKU a número.
4. Generar reporte por fila con estado: válido, advertencia, bloqueado o duplicado candidato.
5. Bloquear filas `SIN CODIGO`, ubicaciones `0-0-0`, lotes `-` sin decisión y datos con referencias incompletas.
6. Revisar candidatos duplicados; no deduplicar automáticamente. Exigir aprobación para cualquier agregación.
7. Conciliar sumas por SKU/lote/ubicación/almacén, reservas, unidades, kg netos/brutos y cantidad de filas.
8. Crear un manifiesto con conteos de aceptados/rechazados/advertencias y los totales antes/después.
9. Importar a un entorno de pruebas, nunca directamente a producción, usando un `import_batch_id` idempotente.
10. Validar consultas, reportes, FEFO/FIFO y trazabilidad; comparar resultados.
11. Obtener aprobación operativa y respaldo recuperable antes de cualquier carga productiva.
12. La carga productiva requerirá una autorización separada y un procedimiento de reversión.

## Reglas de aceptación
- No perder ni alterar silenciosamente ninguna fila de origen.
- Códigos como texto; preservar ceros iniciales.
- Ningún producto sin código validado entra al catálogo definitivo.
- Ninguna ubicación inválida se transforma automáticamente.
- No reconstruir reservas individuales a partir de un total sin referencias; mantener saldo reservado agregado en staging hasta definir su origen.
- Disponible siempre se deriva y se contrasta con la fuente.
- Todo registro migrado mantiene referencia al archivo, hoja y fila de origen.
- La suma de unidades, reservas y pesos debe conciliar exactamente o quedar explicada por diferencias aprobadas.

## Bloqueos actuales
No se dispone en el Excel de SSCC, movimientos históricos ni referencias individuales de reservas. El archivo solo contiene INSUMOS. No existe evidencia en esta hoja para crear existencias de `and insumos`. No se ha confirmado físicamente ningún saldo. No se ha ejecutado ninguna migración.
