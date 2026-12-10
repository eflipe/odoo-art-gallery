# 🗺️ Roadmap & TODO - Odoo Art Gallery & Marketplace

Este documento detalla las próximas funcionalidades, mejoras y refactorizaciones planificadas para el proyecto. Sirve como hoja de ruta para el desarrollo continuo.

## ✅ Funcionalidades Completadas

*   **Núcleo del catálogo:** Gestión de obras, artistas y departamentos.
*   **Importación asíncrona:** Importación paginada en segundo plano mediante cron, control de reintentos y deduplicación por identificador externo.
*   **Marketplace:** Publicación de obras, solicitudes de compra y gestión del ciclo de venta.
*   **Comisiones y doble facturación:** Cálculo de comisiones, generación de factura al comprador y factura de proveedor al artista.
*   **Portal web público:** Visualización de obras publicadas y formulario de consultas de compra.
*   **Dashboards Interactivos:** Gráficos Chart.js, filtros por período, distribución por departamento, principales artistas, paginación y KPIs del catálogo.
*   **App Launcher personalizado:** Navegación visual hacia las aplicaciones principales desde el backend de Odoo.

## 🚧 En Progreso / Próximas Prioridades

### 1. Reportes PDF (Certificado de Autenticidad)

*   **Objetivo:** Generar un PDF profesional al momento de concretar una venta.
*   **Características:**
    *   Botón "Imprimir Certificado" en el formulario de `artwork_sale`.
    *   Reporte en QWeb con el logo de la galería, imagen de la obra, datos del artista, comprador, fecha y firmas.
    *   Código QR o de barras para validar la autenticidad.

## 🛡️ Seguridad y Roles (Backend)

*   **Objetivo:** Implementar un sistema de permisos granulares.
*   **Características:**
    *   Crear grupos: `Galería / Gerente` y `Galería / Vendedor`.
    *   Reglas de registro (`ir.rule`): El vendedor no puede ver los campos de comisión ni borrar artistas.
    *   Restringir la reversión de ventas (`action_reset_to_published`) solo al Gerente.

## 🌐 Portal del Artista (Web)

*   **Objetivo:** Darle visibilidad al artista sobre sus ventas.
*   **Características:**
    *   Acceso web para el `res.partner` del artista.
    *   Vista de "Mis Obras" y "Mis Ventas".
    *   Estado de liquidaciones (cuánto dinero se le debe a la galería y cuánto ya se le pagó).

## 📊 Portal del Coleccionista

*   **Objetivo:** Convertir el portal público en un espacio autenticado de seguimiento y fidelización.
*   **Características:**
    *   Favoritos y alertas personalizadas por artista, técnica y rango de precio.
    *   Seguimiento del estado de consultas de compra.
    *   Historial de compras, facturas y certificados de autenticidad.
    *   Recomendaciones basadas en obras consultadas y compradas.
    *   Reutilización segura del `res.partner` existente para evitar contactos duplicados.

## 💼 CRM y Embudo Comercial

*   **Objetivo:** Gestionar cada solicitud de compra como una oportunidad comercial medible.
*   **Características:**
    *   Responsable, prioridad, próxima actividad y fecha de vencimiento en `purchase_request`.
    *   Plantillas de correo y recordatorios automáticos.
    *   Alertas por solicitudes sin respuesta o fuera del SLA definido.
    *   Razones de pérdida y métricas del embudo: consulta, contacto, negociación y venta.
    *   Cron diario para detectar oportunidades abandonadas.

## 📈 Rentabilidad e Inteligencia de Inventario

*   **Objetivo:** Agregar indicadores accionables para decisiones de catálogo y precios.
*   **Características:**
    *   Margen neto y comisiones por artista, departamento y período.
    *   Antigüedad, rotación y valor del inventario publicado.
    *   Tasa de conversión por obra, artista, técnica y vendedor.
    *   Obras con más consultas, abandonos y ventas.
    *   Reportes exportables a Excel y PDF.
    *   Ampliar los KPIs existentes con ingresos netos, comisiones pagadas y valor del inventario.

## 🚀 CI/CD y Entornos Reproducibles

*   **Objetivo:** Automatizar la validación, prueba y despliegue seguro del proyecto.
*   **Características:**
    *   Pipeline para linting de Python, validación XML y compilación de assets.
    *   PostgreSQL desechable con ejecución automática de pruebas Odoo.
    *   Pruebas prioritarias para importación, doble facturación, permisos y reversión de ventas.
    *   Construcción reproducible mediante Docker.
    *   Bloqueo de merges y despliegues cuando CI falle.

## 🧹 Refactorización y Deuda Técnica

*   **Validaciones de Modelo:** Añadir restricciones (`@api.constrains`) para que `commission_percentage` esté entre 0 y 100.
*   **Deduplicación de Contactos:** Unificar la lógica de `_find_or_create_partner` del Marketplace con la creación de contactos en `art_gallery.artist` para evitar duplicados globales.
*   **Testing:** Añadir pruebas unitarias y de integración en Odoo para los flujos de doble facturación, importación paginada y gestión de tickets.
*   **Filtros de Importación:** Evaluar la posibilidad de reincorporar el filtro por "Medium" (Técnica) y "Public Domain" (Dominio Público) en el Wizard de importación.
