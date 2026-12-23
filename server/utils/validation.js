const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value) => typeof value === "string" && UUID.test(value);

export const isValidEmail = (value) =>
  typeof value === "string" && value.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

// bcrypt ignores everything after 72 bytes, so longer passwords are refused.
export const isValidPassword = (value) =>
  typeof value === "string" && value.length >= 8 && Buffer.byteLength(value, "utf8") <= 72;

export const parsePage = (value) => {
  const page = Number.parseInt(value, 10);
  return Number.isSafeInteger(page) && page > 0 && page <= 100000 ? page : 1;
};

export const parseProduct = (body) => {
  const text = (value) => (typeof value === "string" ? value.trim() : "");
  const isBlank = (value) => value === undefined || value === null || String(value).trim() === "";
  const name = text(body.name);
  const description = text(body.description);
  const category = text(body.category);
  const price = isBlank(body.price) ? NaN : Number(body.price);
  const stock = isBlank(body.stock) ? NaN : Number(body.stock);

  if (!name || name.length > 255) return { error: "Name is required (at most 255 characters)." };
  if (!description || description.length > 10000) return { error: "Description is required (at most 10000 characters)." };
  if (!category || category.length > 100) return { error: "Category is required (at most 100 characters)." };
  if (!Number.isFinite(price) || price <= 0 || price > 99999999.99) return { error: "Price must be a positive number." };
  if (!Number.isSafeInteger(stock) || stock < 0 || stock > 2147483647) return { error: "Stock must be zero or a positive whole number." };
  return { value: { name, description, category, price, stock } };
};
