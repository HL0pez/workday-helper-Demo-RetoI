def chunk_fixed(data, size):
    if size < 1:
        raise ValueError("el tamano de fragmento debe ser mayor que cero")
    return [data[start:start + size] for start in range(0, len(data), size)]


def two_part_splits(data):
    return [(data[:cut], data[cut:]) for cut in range(1, len(data))]


def multibyte_splits(data):
    splits = []
    offset = 0
    for char in data.decode("utf-8"):
        width = len(char.encode("utf-8"))
        for inner in range(1, width):
            cut = offset + inner
            splits.append((data[:cut], data[cut:]))
        offset += width
    if not splits:
        raise ValueError("los datos no contienen caracteres multibyte")
    return splits
