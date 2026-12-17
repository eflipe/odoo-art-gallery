# 🎨 Odoo Art Gallery & Marketplace

![Odoo Version](https://img.shields.io/badge/Odoo-19.0-purple?style=for-the-badge&logo=odoo)
![Python](https://img.shields.io/badge/Python-3.10+-blue?style=for-the-badge&logo=python)
![License](https://img.shields.io/badge/License-LGPL--3-green?style=for-the-badge)

Una solución ERP/E-commerce completa para la gestión y venta de obras de arte, construida sobre **Odoo 19**. Este proyecto implementa la lógica real de negocio de una galería de arte, incluyendo la gestión de artistas como entidades, el reparto de comisiones (Split), la doble facturación (Cliente/Artista) y un portal web público para recibir solicitudes de compra.

## 🚀 Características Principales

*   **Gestión de Artistas y Obras (`art_gallery`):** Catálogo con metadatos de técnica, dimensiones, departamento, origen y dominio público. Incluye artistas como entidades con contacto, gestión de departamentos e importación paginada y asíncrona desde la API del Art Institute of Chicago. Los trabajos de importación se procesan en segundo plano, muestran progreso y pueden reintentarse.
*   **Embeddings y Obras Relacionadas:** Ollama genera embeddings de 384 dimensiones para recomendar hasta cinco obras relacionadas semánticamente. El cron recorre toda la cola pendiente en tandas de 25 y confirma el progreso tras cada tanda.
*   **Flujo de Venta Real (`art_marketplace`):** Publicación de obras, control de disponibilidad, y cálculo automático de la comisión del artista (Split) en tiempo real.
*   **Contabilidad de Doble Partida:** Al concretar una venta, el sistema genera automáticamente dos facturas en Odoo: una **Factura de Cliente** por el 100% del valor (Ingreso) y una **Factura de Proveedor** por la comisión del artista (Costo/Pasivo).
*   **Gestión de Tickets (Leads):** Un portal web público permite a los clientes mostrar interés. El galerista gestiona estos tickets (New -> Contacted -> Won) y evita la duplicación de contactos.
*   **App Launcher Personalizado (`art_app_launcher`):** Un reemplazo nativo del menú de aplicaciones, con una grilla visual (OWL) de todas las apps instaladas, accesible desde el systray (botón 🏠).
*   **Dashboards Interactivos:** Un **Dashboard Visual** permite recorrer el catálogo con paginación y filtros por artista y año. Un **Dashboard Analítico** presenta gráficos estadísticos con Chart.js sobre departamentos y artistas principales, actualizables mediante filtros interactivos por año.

## 🛠️ Requisitos Previos

*   **Docker** y **Docker Compose** instalados.
*   **Git** para clonar el repositorio.

## 📦 Instalación y Ejecución

1.  **Clonar el repositorio:**
    ```bash
    git clone https://github.com/TU-USUARIO/odoo-art-marketplace.git
    cd odoo-art-marketplace
    ```
2.  **Levantar Odoo, PostgreSQL y Ollama:**
    ```bash
    docker compose up -d
    ```
3.  **Abrir Odoo:**
    - Navegar a `http://localhost:8069`.
    - Crear una base de datos e instalar `Art Gallery` y, si se necesita venta, `Art Marketplace`.

## ⚡ Uso Rápido

1.  Abre **Art Gallery → Artworks**.
2.  Pulsa **Wizard Import by Year**.
3.  Indica el año inicial, el año final y la cantidad máxima de obras. Puedes seleccionar opcionalmente un departamento.
4.  Pulsa **Import**. El wizard encola el trabajo y vuelve inmediatamente; no es necesario mantener abierta la pantalla.
5.  Consulta el estado, los resultados obtenidos y creados, o los errores, en **Art Gallery → Import Jobs**.
6.  Usa intervalos no superpuestos para búsquedas grandes. Cada consulta de la API permite como máximo 1.000 resultados; por ejemplo, divide `1500-1600` en `1500-1524`, `1525-1549`, `1550-1574` y `1575-1600`. También puedes filtrar por departamento.
7.  Para fechas antes de nuestra era usa números negativos. Por ejemplo, `-500` representa aproximadamente 500 a. C.
8.  La acción planificada **Art Gallery: generate artwork embeddings** procesa automáticamente las obras pendientes mediante Ollama. Recorre toda la cola en tandas de 25, hace un commit al final de cada tanda y registra cuántas obras quedan.
9.  Si Ollama deja de responder, el cron conserva las tandas ya confirmadas y se detiene. Las obras que sigan pendientes se vuelven a procesar en la siguiente ejecución programada.

Consulta [addons/art_gallery/EMBEDDINGS.md](addons/art_gallery/EMBEDDINGS.md) para conocer la arquitectura, configuración, estados y solución de problemas de los embeddings.