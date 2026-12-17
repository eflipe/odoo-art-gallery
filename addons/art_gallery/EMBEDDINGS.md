# Embeddings y obras relacionadas con Ollama

## Índice

1. Objetivo
2. Arquitectura general
3. Configuración de Ollama
4. Campos del modelo
5. Construcción del texto
6. Generación y almacenamiento del embedding
7. Generación manual desde la interfaz
8. Invalidación por cambios
9. Procesamiento automático con cron
10. Comparación semántica
11. Cálculo de obras relacionadas
12. Flujo completo
13. Manejo de errores
14. Monitoreo mediante logs
15. Consideraciones de rendimiento
16. Referencias del código

## 1. Objetivo

La integración permite convertir la información descriptiva de una obra en un
vector numérico denominado **embedding**. Después, Odoo compara los vectores
para encontrar hasta cinco obras relacionadas semánticamente.

El proceso utiliza:

- Odoo 19.
- Ollama ejecutándose en Docker.
- El modelo `all-minilm`.
- Vectores de 384 dimensiones.

El embedding no determina una equivalencia artística exacta. Representa una
cercanía semántica aproximada entre los textos que describen las obras.

## 2. Arquitectura general

El flujo principal es:

```text
Obra de Odoo
    |
    | Título, artista, técnica, descripción y año
    v
Texto descriptivo
    |
    | Solicitud HTTP POST
    v
Ollama /api/embed
    |
    | Vector de 384 números
    v
Campo embedding de Odoo
    |
    | Similitud de coseno
    v
Cinco obras relacionadas
```

El cron genera los embeddings en segundo plano. La comparación se ejecuta
cuando Odoo calcula el campo `related_artwork_ids`.

## 3. Configuración de Ollama

Los valores predeterminados se encuentran en
[data/ollama_config.xml](data/ollama_config.xml):

```xml
<record id="config_parameter_ollama_url" model="ir.config_parameter">
    <field name="key">art_gallery.ollama_url</field>
    <field name="value">http://ollama:11434/api/embed</field>
</record>

<record id="config_parameter_ollama_model" model="ir.config_parameter">
    <field name="key">art_gallery.ollama_model</field>
    <field name="value">all-minilm</field>
</record>
```

### Parámetros

| Parámetro | Valor predeterminado | Función |
|---|---|---|
| `art_gallery.ollama_url` | `http://ollama:11434/api/embed` | Endpoint HTTP de Ollama |
| `art_gallery.ollama_model` | `all-minilm` | Modelo que genera los vectores |

El nombre `ollama` corresponde al servicio definido en
[docker-compose.yml](../../docker-compose.yml). Dentro de la red de Docker,
Odoo puede acceder al contenedor mediante esa dirección.

### Payload

Un **payload** es el cuerpo de datos enviado dentro de una solicitud HTTP.

Para generar un embedding se envía:

```json
{
  "model": "all-minilm",
  "input": "Water Lily Pond by Claude Monet. Oil on canvas. Year: 1900"
}
```

- `model`: modelo que procesará el texto.
- `input`: texto que describe la obra.

## 4. Campos del modelo

El flujo utiliza los siguientes campos de `art_gallery.artwork`:

```python
embedding = fields.Text(string='Embedding', readonly=True)

embedding_status = fields.Selection(
    [
        ('pending', 'Pending'),
        ('done', 'Generated'),
        ('error', 'Error'),
    ],
    default='pending',
    required=True,
    readonly=True,
    index=True,
)

embedding_date = fields.Datetime(readonly=True)
embedding_source_hash = fields.Char(readonly=True)
embedding_error = fields.Text(readonly=True)
```

### Significado de los estados

| Estado | Descripción |
|---|---|
| `pending` | La obra espera la generación de su embedding |
| `done` | Ollama generó y Odoo guardó el vector |
| `error` | La solicitud falló o la respuesta fue inválida |

### Información adicional

- `embedding_date`: fecha y hora de la última generación correcta.
- `embedding_source_hash`: huella digital del texto que generó el vector.
- `embedding_error`: último error registrado.

El embedding se guarda como `Text` porque el resultado es una lista de números.
Para almacenarlo se utiliza `json.dumps()`.

## 5. Construcción del texto

### Función `_get_embedding_text()`

```python
def _get_embedding_text(self):
    """Build the textual content that Ollama converts into an embedding."""
    self.ensure_one()
    return (
        f"{self.name} by {self.artist_id.name}. "
        f"{self.medium_display or ''}. {self.description or ''}. "
        f"Year: {self.year or ''}"
    )
```

#### Responsabilidad

Construir el texto que representa la obra.

#### Datos utilizados

- Título.
- Artista relacionado.
- Técnica o medio.
- Descripción.
- Año.

#### Entrada

No recibe argumentos. Opera sobre `self`.

`self.ensure_one()` exige que `self` contenga exactamente una obra. Esto evita
que se intente construir un solo payload a partir de múltiples registros.

#### Retorno

Devuelve una cadena de texto. Ejemplo:

```text
The Starry Night by Vincent van Gogh. Oil on canvas. A night landscape with
stars and a village. Year: 1889
```

### Función `_get_embedding_source_hash()`

```python
def _get_embedding_source_hash(self):
    """Return a stable hash identifying the current embedding source."""
    self.ensure_one()
    return hashlib.sha256(
        self._get_embedding_text().encode('utf-8'),
    ).hexdigest()
```

#### Responsabilidad

Crear una huella SHA-256 del texto utilizado.

#### Funcionamiento

1. Obtiene el texto mediante `_get_embedding_text()`.
2. Lo convierte a bytes UTF-8.
3. Calcula su hash SHA-256.
4. Devuelve una representación hexadecimal.

Si cambia el título, artista, técnica, descripción o año, normalmente también
cambia el hash.

## 6. Generación y almacenamiento del embedding

### Función `_generate_and_store_embedding()`

Esta es la función central que se comunica con Ollama.

```python
def _generate_and_store_embedding(self):
    """Request one Ollama embedding and persist it with its metadata."""
    self.ensure_one()
    config = self.env['ir.config_parameter'].sudo()
    ollama_url = config.get_param(
        'art_gallery.ollama_url',
        'http://ollama:11434/api/embed',
    )
    ollama_model = config.get_param(
        'art_gallery.ollama_model',
        'all-minilm',
    )
```

#### Paso 1: Leer la configuración

Odoo recupera los parámetros del sistema:

```python
ollama_url = config.get_param(
    'art_gallery.ollama_url',
    'http://ollama:11434/api/embed',
)
```

El segundo argumento es el valor predeterminado si el parámetro no existe.

`sudo()` permite que el cron lea la configuración sin depender de los
permisos del usuario.

#### Paso 2: Identificar el contenido fuente

```python
source_hash = self._get_embedding_source_hash()
```

El hash representa el texto exacto que será enviado a Ollama.

#### Paso 3: Enviar la solicitud

```python
response = requests.post(
    ollama_url,
    json={
        'model': ollama_model,
        'input': self._get_embedding_text(),
    },
    timeout=15,
)
```

Parámetros de `requests.post()`:

- `ollama_url`: URL destino.
- `json`: cuerpo de la solicitud.
- `timeout=15`: tiempo máximo de espera.

#### Paso 4: Verificar la respuesta HTTP

```python
response.raise_for_status()
```

Esta llamada lanza una excepción si Ollama devuelve un código `4xx` o `5xx`.

#### Paso 5: Obtener el vector

```python
payload = response.json()
embeddings = (
    payload.get('embeddings')
    if isinstance(payload, dict)
    else None
)
```

Respuesta esperada:

```json
{
  "embeddings": [
    [0.012, -0.041, 0.305, "..."]
  ]
}
```

El vector utilizado es:

```python
embedding = embeddings[0]
```

#### Paso 6: Validar la respuesta

Se comprueba que Ollama haya devuelto una lista:

```python
if not embeddings or not isinstance(embeddings[0], list):
    raise ValueError(
        'The Ollama response does not contain an embedding.'
    )
```

Se valida el tamaño:

```python
if len(embedding) != 384:
    raise ValueError(...)
```

También se comprueba que todos los valores sean numéricos:

```python
if not all(isinstance(value, (int, float)) for value in embedding):
    raise ValueError(...)
```

Estas validaciones evitan guardar datos que posteriormente no puedan compararse.

#### Paso 7: Guardar el resultado

```python
self.write({
    'embedding': json.dumps(embedding),
    'embedding_status': 'done',
    'embedding_date': fields.Datetime.now(),
    'embedding_source_hash': source_hash,
    'embedding_error': False,
})
```

`json.dumps()` convierte:

```python
[0.012, -0.041, 0.305]
```

en texto JSON:

```text
[0.012, -0.041, 0.305]
```

#### Retorno y excepciones

La función no tiene retorno explícito. Por lo tanto, devuelve `None` cuando
termina correctamente.

Puede lanzar:

- `requests.exceptions.RequestException`: timeout, conexión o error HTTP.
- `json.JSONDecodeError`: respuesta JSON mal formada.
- `TypeError`: tipos de datos incompatibles.
- `ValueError`: vector ausente, tamaño inválido o valores incorrectos.

La función no captura las excepciones. El código que la llama, manual o cron,
decide cómo presentar o registrar el fallo.

## 7. Generación manual desde la interfaz

### Función `action_generate_embedding()`

```python
def action_generate_embedding(self):
    """Generate the current artwork embedding and notify the user."""
    self.ensure_one()
    try:
        self._generate_and_store_embedding()
```

Esta función es ejecutada por el botón:

```xml
<button name="action_generate_embedding"
        type="object"
        string="Generate Embedding"
        class="oe_highlight"/>
```

### Caso exitoso

Se muestra una notificación:

```python
return {
    'type': 'ir.actions.client',
    'tag': 'display_notification',
    'params': {
        'title': 'Embedding generated',
        'message': 'Related artworks can now be calculated for this artwork.',
        'type': 'success',
    },
}
```

### Error de conexión

```python
except requests.exceptions.RequestException as exc:
    self.write({
        'embedding_status': 'error',
        'embedding_error': str(exc),
    })
    raise UserError(
        'Ollama did not respond. '
        'Check that the service is available and try again.'
    )
```

El usuario recibe un mensaje claro en lugar de un error técnico de Python.

### Respuesta inválida

También se captura `TypeError`, `ValueError` y `JSONDecodeError` para indicar
que Ollama respondió de forma inesperada.

## 8. Invalidación por cambios

### Función `write()`

```python
def write(self, vals):
    """Invalidate generated embeddings when semantic source fields change."""
```

Esta sobreescritura se ejecuta cuando cambia una obra.

Los campos semánticos son:

```python
source_fields = {
    'name',
    'artist_id',
    'medium_display',
    'description',
    'year',
}
```

Si alguno aparece en `vals`, el embedding anterior deja de ser válido:

```python
if source_fields.intersection(vals):
    vals.update({
        'embedding': False,
        'embedding_status': 'pending',
        'embedding_date': False,
        'embedding_source_hash': False,
        'embedding_error': False,
    })
```

Por ejemplo, si se corrige una descripción:

```python
artwork.write({'description': 'Nueva descripción'})
```

la obra vuelve automáticamente a `pending`. El cron generará posteriormente
un nuevo vector.

Al finalizar llama al método original:

```python
return super().write(vals)
```

## 9. Procesamiento automático con cron

### Declaración del cron

El cron se define en [views/embedding_cron.xml](views/embedding_cron.xml):

```xml
<record id="ir_cron_generate_embeddings" model="ir.cron">
    <field name="name">Art Gallery: generate artwork embeddings</field>
    <field name="model_id" ref="model_art_gallery_artwork"/>
    <field name="state">code</field>
    <field name="code">model._cron_generate_embeddings(process_all=True)</field>
    <field name="interval_number">10</field>
    <field name="interval_type">minutes</field>
    <field name="active" eval="True"/>
</record>
```

Se ejecuta cada 10 minutos y llama a:

```python
model._cron_generate_embeddings(process_all=True)
```

Con `process_all=True`, una ejecución recorre todas las obras pendientes en
tandas consecutivas de 25. Cada tanda confirma su progreso antes de iniciar la
siguiente.

### Función `_cron_generate_embeddings()`

```python
@api.model
def _cron_generate_embeddings(self, batch_size=25, process_all=False):
    """Generate embeddings and commit progress after every batch."""
```

#### Decorador `@api.model`

Permite ejecutar la función directamente desde el modelo, sin que `self`
represente una obra concreta.

#### Parámetro

- `batch_size`: cantidad máxima de registros por tanda. El valor predeterminado
  es 25.
- `process_all`: continúa con las tandas restantes cuando es `True`. El valor
  predeterminado es `False`, útil para ejecuciones limitadas.

#### Retorno

No devuelve un valor explícito.

### Paso 1: Registrar el inicio

```python
started_at = fields.Datetime.now()
pending_count = self.search_count([
    ('embedding_status', 'in', ('pending', 'error')),
])

_logger.info(
    'Embedding cron started at %s with %s pending records.',
    started_at,
    pending_count,
)
```

Ejemplo:

```text
Embedding cron started at 2026-12-15 12:41:44 with 1368 pending records.
```

### Paso 2: Seleccionar obras pendientes

```python
pending = self.search(
    [('embedding_status', '=', 'pending')],
    order='id',
    limit=batch_size,
)
```

- Se procesan como máximo 25 por tanda.
- Las de menor ID se procesan primero.

### Paso 3: Reintentar errores

Solo si no existen obras pendientes y todavía no se intentaron los errores:

```python
if not pending and not errors_retried:
    pending = self.search(
        [('embedding_status', '=', 'error')],
        order='id',
        limit=batch_size,
    )
    retrying_errors = bool(pending)
    errors_retried = retrying_errors
```

Las obras nuevas tienen prioridad sobre los reintentos.

### Paso 4: Terminar cuando no existe trabajo

```python
if not pending:
    break
```

### Paso 5: Procesar cada obra

```python
for artwork in pending:
    try:
        with self.env.cr.savepoint():
            artwork._generate_and_store_embedding()
        batch_success_count += 1
```

El `savepoint` crea un punto de recuperación en PostgreSQL. Un fallo en una
obra puede revertirse sin eliminar el trabajo realizado anteriormente.

### Paso 6: Manejar una caída de Ollama

```python
except requests.exceptions.RequestException as exc:
    artwork.write({
        'embedding_status': 'error',
        'embedding_error': str(exc),
    })
    batch_error_count += 1
    ollama_unavailable = True
    break
```

El cron se detiene porque continuar enviando solicitudes durante una caída
probablemente produciría más errores y timeouts.

### Paso 7: Manejar respuestas inválidas

```python
except (TypeError, ValueError, json.JSONDecodeError) as exc:
    artwork.write({
        'embedding_status': 'error',
        'embedding_error': str(exc),
    })
```

Este tipo de error se considera específico de una obra o respuesta. El cron
puede continuar procesando las siguientes.

### Paso 8: Confirmar cada tanda

```python
self.env.cr.commit()
```

El progreso se confirma una vez cada 25 registros procesados. Si una tanda
posterior falla, las tandas anteriores permanecen guardadas.

### Paso 9: Continuar o detener el procesamiento

Con `process_all=True`, el cron selecciona la siguiente tanda inmediatamente.
No se reactiva como una ejecución nueva, sino que continúa dentro de la misma
ejecución y realiza un `commit()` entre tandas.

El procesamiento se detiene cuando:

- No quedan registros pendientes o con error.
- Ollama deja de responder.
- Se completa el intento limitado de registros con error.

Con `process_all=False`, solamente se procesa una tanda.

### Paso 10: Registrar la finalización

```python
_logger.info(
    'Embedding cron finished at %s. Started with %s pending records; '
    'processed %s batches with %s successes and %s errors.',
    fields.Datetime.now(),
    pending_count,
    processed_batches,
    success_count,
    error_count,
)
```

Ejemplo:

```text
Embedding batch 1 committed: 25 successful, 0 errors, 1343 records remaining.
Embedding batch 2 committed: 25 successful, 0 errors, 1318 records remaining.
```

## 10. Comparación semántica

### Función `_cosine_similarity()`

```python
@staticmethod
def _cosine_similarity(vector_a, vector_b):
```

#### Responsabilidad

Calcular la similitud de coseno entre dos embeddings.

#### Parámetros

- `vector_a`: vector de la obra actual.
- `vector_b`: vector de la obra candidata.

Ambos deben contener la misma cantidad de dimensiones.

#### Validación inicial

```python
if len(vector_a) != len(vector_b) or not vector_a:
    return 0.0
```

Los vectores incompatibles o vacíos reciben una similitud de `0.0`.

#### Magnitudes

```python
norm_a = sum(value * value for value in vector_a) ** 0.5
norm_b = sum(value * value for value in vector_b) ** 0.5
```

También se evita dividir por cero:

```python
if not norm_a or not norm_b:
    return 0.0
```

#### Producto escalar

```python
dot_product = sum(
    value_a * value_b
    for value_a, value_b in zip(vector_a, vector_b)
)
```

#### Resultado

```python
return dot_product / (norm_a * norm_b)
```

La similitud de coseno compara la dirección de ambos vectores:

- Cercano a `1`: significado similar.
- Cercano a `0`: poca relación detectable.
- Cercano a `-1`: conceptos opuestos.

La magnitud de los vectores no altera la comparación, solo su orientación.

## 11. Cálculo de obras relacionadas

### Función `_compute_related_artworks()`

```python
@api.depends('embedding')
def _compute_related_artworks(self):
```

#### Dependencia

`@api.depends('embedding')` indica que el cálculo debe actualizarse cuando
cambie el embedding de una obra.

### Paso 1: Buscar obras disponibles

```python
artworks_with_embeddings = self.search([
    ('embedding', '!=', False),
])
```

Solo participan obras que ya tienen un embedding.

### Paso 2: Decodificar los JSON

```python
vector = json.loads(artwork.embedding)
```

El texto se convierte nuevamente en una lista numérica.

### Paso 3: Validar los vectores

```python
if (
    isinstance(vector, list)
    and len(vector) == 384
    and all(isinstance(value, (int, float)) for value in vector)
):
    decoded_embeddings[artwork.id] = vector
```

Los embeddings inválidos se ignoran y se registra un `warning`.

### Paso 4: Ignorar la obra actual

```python
if candidate.id == artwork.id:
    continue
```

Una obra no puede aparecer entre sus propias recomendaciones.

### Paso 5: Calcular similitudes

```python
similarity = self._cosine_similarity(
    artwork_vector,
    candidate_vector,
)
similarities.append((similarity, candidate.id))
```

Se construye una tupla con:

```text
(puntuación de similitud, ID de la obra candidata)
```

### Paso 6: Ordenar por puntuación

```python
similarities.sort(reverse=True)
```

Las obras más similares aparecen primero.

### Paso 7: Asignar las cinco mejores

```python
artwork.related_artwork_ids = self.env[
    'art_gallery.artwork'
].browse([
    candidate_id
    for _similarity, candidate_id in similarities[:5]
])
```

El `Many2many` calculado recibe hasta cinco obras.

Si la obra no tiene un embedding válido:

```python
artwork.related_artwork_ids = False
```

## 12. Flujo completo

```text
1. Odoo crea o modifica una obra.
2. La obra queda con embedding_status = pending.
3. El cron se ejecuta cada 10 minutos.
4. Odoo selecciona hasta 25 obras.
5. _get_embedding_text() crea el texto descriptivo.
6. _get_embedding_source_hash() identifica ese texto.
7. requests.post() envía el payload a Ollama.
8. Ollama devuelve un vector de 384 dimensiones.
9. Odoo valida la respuesta.
10. json.dumps() convierte el vector en texto JSON.
11. Odoo guarda el embedding y el estado done.
12. _compute_related_artworks() compara la obra con otras.
13. _cosine_similarity() calcula cada puntuación.
14. Odoo conserva las cinco mayores.
15. La vista presenta las recomendaciones como tarjetas.
```

## 13. Manejo de errores

### Ollama no responde

Puede producir:

- Timeout.
- Nombre de host no resoluble.
- Contenedor detenido.
- Rechazo de conexión.

El registro queda con `embedding_status = error` y el detalle se guarda en
`embedding_error`.

### Ollama devuelve un resultado inválido

Posibles causas:

- JSON mal formado.
- Ausencia de `embeddings`.
- Vector vacío.
- Vector sin 384 dimensiones.
- Valores no numéricos.

### Aislamiento de errores

Los `savepoint` permiten procesar el lote sin perder los registros exitosos si
una solicitud posterior falla.

## 14. Monitoreo mediante logs

Inicio:

```text
Embedding cron started at 2026-12-15 12:41:44 with 1368 pending records.
```

Finalización:

```text
Embedding cron finished at 2026-12-15 12:41:45. Started with 1368 pending
records; processed 25 successfully and 0 with errors.
```

Error:

```text
Ollama is unavailable while generating embedding for artwork 3635:
HTTPConnectionPool(...) Read timed out.
```

El número que aparece como `artwork 3635` es el ID interno de la obra en Odoo.

## 15. Consideraciones de rendimiento

La generación trabaja en lotes para evitar:

- Bloquear workers de Odoo durante demasiado tiempo.
- Saturar Ollama.
- Perder todo el trabajo ante un error al final del lote.

La comparación de obras todavía se realiza en Python:

```text
1 obra × todas las demás obras con embedding
```

Para varios cientos de obras es razonable. Si el catálogo crece a miles de
registros, conviene considerar:

- pgvector en PostgreSQL.
- Un índice vectorial.
- Una tabla persistente de recomendaciones.
- Un cron separado para precomputar similitudes.

## 16. Referencias del código

- Modelo y métodos:
  [models/artwork.py](models/artwork.py)
- Configuración de parámetros:
  [data/ollama_config.xml](data/ollama_config.xml)
- Cron:
  [views/embedding_cron.xml](views/embedding_cron.xml)
- Formulario y tarjetas relacionadas:
  [views/artwork_views.xml](views/artwork_views.xml)
- Estilos de las tarjetas:
  [static/src/css/dashboard.css](static/src/css/dashboard.css)
- Registro de datos y assets:
  [__manifest__.py](__manifest__.py)
