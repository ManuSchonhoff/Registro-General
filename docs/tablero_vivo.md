# Tablero en vivo

Página (artifact privado) que lee el Registro General y Calculo Semanal mientras está abierta y arma cierres en PDF.
**Solo lee**: el permiso de la página incluye únicamente `get_spreadsheet` y `get_values` del conector Google Sheets.
Nunca agregarle herramientas de escritura.

## Cómo funciona

- Al abrir muestra el historial guardado (`historia.json`) y enseguida lee en vivo la semana en curso (cada
  `refresco_seg` segundos), la anterior y las dos últimas pestañas de Calculo Semanal (cada 5 a 10 minutos).
- Las semanas nuevas se descubren solas por el nombre de la pestaña (`DD/MM - DD/MM`). El Registro de otro año se agrega
  desde Ajustes pegando el link.
- Ajustes, intereses a favor y alertas revisadas se guardan en la base del artifact (`ajustes/aj`, `ajustes/vistas`).

## Archivos (`tablero_vivo/`)

| Archivo | Qué hace |
|---|---|
| `motor.js` | Lee una hoja semanal (texto con formato) y saca operaciones, cierres, cajas y pendientes |
| `calculo.js` | Lee una pestaña de Calculo Semanal |
| `semana.js` | Une todo en una semana y la comprime para el historial |
| `analisis.js` | Productos, precios de referencia, resultado, volumen, costo del stock, cuentas |
| `alertas.js` | Alertas con la fila exacta |
| `app.js`, `vivo.js`, `pdf.js`, `plantilla.html` | Pantallas, lectura en vivo, PDF/CSV y diseño |
| `volcar.py`, `armar.js`, `prueba.js` | Pasar un Excel al formato en vivo, armar la página y probar el motor |

Criterios y umbrales en `config.json` (`tablero_vivo` y `tablero_v2.umbrales`). Los ids de las planillas, los inversores y
los intereses iniciales van en `datos/fuentes_tablero.json` (no se versiona).

## Reglas de cálculo

- **Caja propia** = fila 5 + fila 6 de la hoja + imputaciones de lo finalizado (operaciones y pendientes de arriba con Fin).
  En una hoja cerrada cuenta toda fila imputada. **Física** = propia + pendientes abiertos; tiene que dar igual a la fila 4.
- **Neto** como en Calculo Semanal: dólares y USDT 1 a 1, pesos a la cotización del dueño, euros a `eur_dueno`, más la deuda y
  el USDT cargados a mano. USD BsAs va 1 a 1 (Calculo Semanal lo deja afuera o lo divide por la cotización). Polígono y
  Cañitas (propiedad recibida en pago) valen lo cargado. Las garantías de `cajas_sin_valor` (Millamapu,
  Charcas, Promar) no cuentan. Una caja nueva que no esté en `config.json` dispara una alerta. **Ganancia neta** = neto menos el de la semana anterior. La semana en curso se estima con la
  última cotización cargada.
- **Renglones**: cada imputación se valúa al precio medio del día; la diferencia contra la cotización del dueño va en
  "Efecto del dólar" y "Valuar el USDT a la par". La suma da la ganancia neta. Lo que no sale de las operaciones queda en
  "Cargado a mano y ajustes".
- **Resultado por operación, cliente, operador y producto**: precio contra precio (Debe y Haber), no imputaciones, porque el
  cliente y USDT General suelen repartirse la imputación entre dos filas.
- **Volumen**: igual que `metodologia.md`, sin contar cargos en una sola caja (alrededor de 2% menos).
- **Costo del stock**: últimas compras que cubren lo que hay, sin las calzadas con una venta del mismo monto en filas vecinas.
- Mes y año suman las semanas que cerraron dentro del período; el volumen va por fecha de operación.

## Rehacer la página

```
python3 -I tablero_vivo/volcar.py datos/<registro>.xlsx /tmp/registro.json
python3 -I tablero_vivo/volcar.py datos/<calculo>.xlsx /tmp/calculo.json --calculo
node tablero_vivo/prueba.js /tmp/registro.json /tmp/calculo.json
node tablero_vivo/armar.js /tmp/registro.json /tmp/calculo.json datos/fuentes_tablero.json salidas/tablero_vivo
```

Publicar `tablero.html` con `historia.json` al lado, en la misma dirección de siempre. La salida tiene datos de clientes.
