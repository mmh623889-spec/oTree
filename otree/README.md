# Experimento de Cournot en oTree

Implementación del diseño del **Avance del Trabajo**, secciones 5 y 6, para el experimento de Kamila Caldas y Gabriela Peralta. Cada sesión recibe una sola condición y cada grupo de 12 participantes interactúa durante 30 periodos. Los primeros 10 tienen mercados fijos de 1, 2, 3 y 6 empresas asignados al azar. En los siguientes 20 cada empresa elige el mercado y, después de conocer su tamaño, decide cuánto producir.

## Abrir y ejecutar en Visual Studio Code

1. Descomprime el ZIP y abre la carpeta **Experimento_Cournot_oTree** con **Archivo → Abrir carpeta**. Debes ver `settings.py` en la raíz.
2. Instala Python 3.13 y abre una terminal PowerShell de VS Code (**Terminal → Nueva terminal**). Ejecuta:

   ```powershell
   py -3.13 -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   .\.venv\Scripts\otree.exe devserver
   ```

   Si `py` no existe, usa `python -m venv .venv` con el ejecutable de Python instalado. Los comandos restantes son los mismos.
3. Abre [http://localhost:8000](http://localhost:8000). Para una prueba manual, elige **Piloto técnico P1** en **Demo** o crea una sesión desde **Sessions**. Usa 12 enlaces distintos, uno por participante. En laboratorio, recoge el consentimiento antes de entregar los enlaces. Con menos de 12 personas por grupo, las pantallas de espera requieren que se completen los puestos antes de avanzar.
4. Para ensayar los 30 periodos con participantes automatizados, detén el servidor de desarrollo con **Ctrl+C** y ejecuta:

   ```powershell
   .\.venv\Scripts\otree.exe test piloto_p1
   ```

   También puedes probar `t1`, `t3` o cualquier otra configuración. Mantén separadas las sesiones con bots y las sesiones de recolección.

## Antes de abrir una sesión con participantes

Este proyecto acepta una base PostgreSQL mediante la variable de entorno `DATABASE_URL`. oTree guarda en esa base las decisiones, respuestas, sesiones y resultados. El proyecto no incluye una base remota ni credenciales: crea una base PostgreSQL en el proveedor donde alojes oTree y define su URL como secreto privado del servidor. No publiques esa URL en GitHub ni la pongas en un archivo versionado.

Instala los requisitos, incluido el adaptador de PostgreSQL:

```sh
python -m pip install -r requirements.txt
```

Antes de iniciar oTree, configura estas variables en el entorno del servidor:

- `DATABASE_URL` con la cadena de conexión PostgreSQL que entrega tu proveedor.
- `OTREE_PRODUCTION=1` para ocultar los datos de depuración.
- `OTREE_AUTH_LEVEL=STUDY` para restringir la participación a enlaces del estudio.
- `OTREE_ADMIN_PASSWORD` con una contraseña privada para administrar y exportar los datos.
- `OTREE_SECRET_KEY` con una clave aleatoria privada.

Luego, desde esta carpeta, inicializa la base y arranca el servidor de producción:

```sh
otree resetdb
otree prodserver 8000
```

`resetdb` inicializa o reinicia las tablas. No lo ejecutes en una base que ya contenga respuestas que necesites conservar. En desarrollo, si `DATABASE_URL` no está definida, oTree usa `db.sqlite3` local. Los datos de la versión estática de GitHub Pages siguen guardándose en el navegador y no se copian a PostgreSQL.

## Despliegue gratuito de prueba

El archivo `../render.yaml` crea un servidor web de oTree en Render. Crea primero un proyecto PostgreSQL en Neon y guarda su URL de conexión como secreto `DATABASE_URL` de Render. Después importa este repositorio en Render y crea el servicio desde el Blueprint. Render genera automáticamente la contraseña de administración y la clave secreta de oTree.

Después del despliegue, inicializa las tablas una sola vez con `otree resetdb` desde la consola del servicio oTree y usa la misma `DATABASE_URL`. Si la plataforma no ofrece consola, ejecuta `otree resetdb` desde un entorno local con esa URL y los secretos configurados.

Los niveles gratuitos de Neon y Render tienen límites de uso y el servidor de Render se suspende cuando queda inactivo. Puede tardar alrededor de un minuto en despertar. Esta configuración sirve para un piloto. Exporta copias de los datos desde **Data** de oTree y revisa los límites antes de invitar participantes.

Consulta la [especificación de Blueprints de Render](https://render.com/docs/blueprint-spec) y la [guía oficial de PostgreSQL de oTree](https://otree.readthedocs.io/es/latest/server/ubuntu.html).

## Configuraciones

| Código | Puntos por cambio | Información sobre mercados | Uso |
|---|---:|---|---|
| `t1` | 0 | Agregada | Control principal |
| `t3` | 300 | Agregada | Tratamiento principal |
| `piloto_p1` | 300 | Agregada | Piloto técnico sin pago |
| `t2` | 0 | Detallada | Extensión de información |
| `t4` | 300 | Detallada | Extensión de información |
| `t5` | 150 | Agregada | Dosis-respuesta y piloto con pago |
| `t6` | 450 | Agregada | Dosis-respuesta |

El costo se revela al comenzar el periodo 11. En T2 y T4, la fase de elección añade las cantidades de los rivales del mercado propio con códigos estables y la cantidad media histórica por mercado. El orden inverso (E3) queda fuera de esta versión.

## Decisiones operativas

- El mercado del periodo 10 se usa como referencia para cobrar el primer cambio. Ante un tiempo agotado se conserva el mercado o la cantidad anterior. Cuando falta una cantidad anterior, en el periodo 1 se registra 0.
- Se usan cuatro preguntas en cada fase. Con menos de tres aciertos aparecen las correcciones y se pide reintentar. El primer puntaje y el número de intentos quedan registrados.
- Se usan las tasas del avance y una cuota inicial de S/ 5, editable en `settings.py`. La fase 2 tiene piso de cero al sumar sus puntos. Para un caso extremo con suma monetaria negativa se aplica además un piso de cero al total. Los componentes en soles se redondean al céntimo al cierre.
- El beneficio promedio del historial se calcula antes del costo de cambio. La persistencia de rivales se deja vacía si no había rivales en el periodo anterior. Si queda un solo mercado ocupado, la dispersión entre mercados se registra como cero.
- La persona que coordina recoge el consentimiento antes del inicio y gestiona el pago privado. Si alguien se retira durante una sesión, los puestos de su grupo quedan vinculados a las pantallas de espera. La gestión de abandonos requiere intervención del equipo de laboratorio.

## Datos para el análisis

En la pestaña **Data** de oTree puedes descargar:

- **Datos de la app Cournot:** una fila por participante y periodo. Incluye elección de mercado, cantidad, beneficios bruto y neto, costo configurado y pagado, tiempos, agotamientos de tiempo, índice de colusión, persistencia de rivales, comprensión, encuesta y pago final.
- **Exportación personalizada de Cournot:** una fila por mercado y periodo de cada grupo, incluidos los mercados vacíos. Incluye tamaño de mercado, cantidad total, precio, beneficio bruto promedio, beneficio de Nash, índice de colusión, tasa de cambio y dispersiones muestrales. Los indicadores de grupo se repiten en sus cuatro filas. Para una tabla a nivel grupo-periodo conserva una sola fila por sesión, grupo y periodo. Para agregar κ, usa una sola observación por mercado-periodo y pondera por el número de empresas.

Los cálculos se encuentran en `cournot/economics.py`. Las rondas, pantallas y exportación se coordinan en `cournot/__init__.py`. Los archivos HTML de `cournot/` contienen los textos que leen los participantes.
