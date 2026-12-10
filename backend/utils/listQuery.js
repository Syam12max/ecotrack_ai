const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

const badRequest = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

function parseInteger(value, name, fallback, max = Number.MAX_SAFE_INTEGER) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw badRequest(`${name} must be a positive integer no greater than ${max}`);
  }
  return parsed;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function createListQuery(query, { searchFields = [], filters = {}, sortFields = [], defaultSort }) {
  const page = parseInteger(query.page, 'page', 1);
  const pageSize = parseInteger(query.pageSize ?? query.limit, 'pageSize', DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  const sortBy = query.sortBy || defaultSort;
  if (!sortFields.includes(sortBy)) throw badRequest('Unsupported sort field');

  const order = query.order || 'asc';
  if (!['asc', 'desc'].includes(order)) throw badRequest('order must be asc or desc');

  const search = String(query.q || '').trim();
  if (search.length > 100) throw badRequest('Search text cannot exceed 100 characters');

  const filter = {};
  for (const [queryKey, parseValue] of Object.entries(filters)) {
    const rawValue = query[queryKey];
    if (rawValue === undefined || rawValue === '') continue;
    const parsedValue = parseValue(rawValue);
    if (parsedValue === undefined) throw badRequest(`Invalid ${queryKey} filter`);
    filter[queryKey] = parsedValue;
  }

  if (search && searchFields.length) {
    filter.$or = searchFields.map((field) => ({
      [field]: { $regex: escapeRegex(search), $options: 'i' },
    }));
  }

  return {
    filter,
    page,
    pageSize,
    sort: { [sortBy]: order === 'desc' ? -1 : 1 },
  };
}

async function findPage(model, options, { populate } = {}) {
  const { filter, page, pageSize, sort } = options;
  const [items, total] = await Promise.all([
    (() => {
      let query = model.find(filter);
      if (populate) query = query.populate(populate);
      return query.sort(sort).skip((page - 1) * pageSize).limit(pageSize).lean();
    })(),
    model.countDocuments(filter),
  ]);

  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}

module.exports = { createListQuery, findPage, badRequest };
