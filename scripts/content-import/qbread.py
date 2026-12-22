import openpyxl, xlrd, glob
def sheets(f):
    if f.endswith(".xls"):
        b = xlrd.open_workbook(f)
        return {s.name: [[s.cell_value(r, c) for c in range(s.ncols)] for r in range(s.nrows)] for s in b.sheets()}
    b = openpyxl.load_workbook(f, data_only=True, read_only=True)
    return {ws.title: [list(r) for r in ws.iter_rows(values_only=True)] for ws in b.worksheets}
