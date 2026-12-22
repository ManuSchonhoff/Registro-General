"""Vuelca un Excel del Registro (hojas semanales) o de Calculo Semanal con el mismo texto con formato que
devuelve la lectura en vivo de Google Sheets, para armar el historial del tablero y probar el motor.

Uso: python3 -I volcar.py <excel> <salida.json> [--calculo]
"""
import datetime as dt
import json
import re
import sys

import openpyxl
from decimal import ROUND_HALF_UP, Decimal
S=re.compile(r"^(\d{2})(\d{2}) - (\d{2})(\d{2})(.*)")
def miles(x,dec):
    q=Decimal(repr(abs(x))).quantize(Decimal(1).scaleb(-dec),rounding=ROUND_HALF_UP)
    s=f"{q:,.{dec}f}"; return s.replace(',','_').replace('.',',').replace('_','.')
def fmt(c):
    v,f=c.value,c.number_format
    if v is None: return ''
    if v is True: return 'TRUE'
    if v is False: return 'FALSE'
    if isinstance(v,(dt.datetime,dt.date)):
        return f"{v.day}/{v.month}" if f=='d/m' else f"{v.day}/{v.month}/{v.year}"
    if isinstance(v,(int,float)):
        if '%' in f:
            return ('-' if v<0 else '')+miles(v*100, 2 if '0.00' in f else 0)+'%'
        if f=='General' or '#' not in f and '0' not in f:
            s=('%.10g'%v).replace('.',','); return s
        dec=len(f.split('.')[1].split('"')[0].strip('_-)( ')) if '.' in f else 0
        dec=min(dec,2) if '.' in f else 0
        s=miles(v,dec); neg='-' if v<0 and s.strip('0,.') else ''
        cur=re.search(r'\[\$([^\]]*)\]',f)
        return neg+(cur.group(1).split('-')[0] if cur else ('$' if '$' in f else ''))+s
    return str(v)

def main():
    ruta, salida, calculo = sys.argv[1], sys.argv[2], "--calculo" in sys.argv
    wb = openpyxl.load_workbook(ruta, data_only=True)
    wf = None if calculo else openpyxl.load_workbook(ruta)
    out = []
    for ws in wb.worksheets:
        m = S.match(ws.title)
        if not m:
            continue
        titulo = f"{m[1]}/{m[2]} - {m[3]}/{m[4]}{m[5]}"
        rows = []
        if calculo:
            rows = [[fmt(c) for c in fila] for fila in ws.iter_rows(min_row=1, max_row=40, max_col=45)]
        else:
            fw = wf[ws.title]
            f_ = [r for r in range(1, 8) if fw.cell(r, 1).value == "Fin"][0]
            det = [fw.cell(r, 6).value for r in range(1, fw.max_row + 1)]
            prim = next(i for i, x in enumerate(det, 1) if x == "Cierre" and i > f_)
            bal = [i for i, x in enumerate(det, 1) if x == "Balance" and f_ < i < prim]
            desde = max(bal) if bal else f_
            for r, fila in enumerate(ws.iter_rows(), 1):
                row = [fmt(c) for c in fila]
                # formato viejo: un número tipeado antes del primer Cierre es un pendiente, no una operación
                if desde < r <= prim and isinstance(fw.cell(r, 4).value, (int, float)):
                    row[3] = "p" + row[3]
                rows.append(row)
        for row in rows:
            while row and row[-1] == "":
                row.pop()
        while rows and not rows[-1]:
            rows.pop()
        out.append([titulo, rows])
    with open(salida, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False)
    print(len(out), "hojas ->", salida)


if __name__ == "__main__":
    main()
