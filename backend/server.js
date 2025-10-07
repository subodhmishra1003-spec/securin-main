import dotenv from "dotenv";
dotenv.config();

import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';

const app = express();
const PORT = process.env.PORT || 3001;

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;


if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase environment variables');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

app.use(cors());
app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    name: 'Recipe API',
    version: '1.0.0',
    endpoints: {
      recipes: '/api/v1/recipes',
      search: '/api/v1/recipes/search',
      health: '/health',
      docs: '/api/v1/docs'
    }
  });
});

app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

app.get('/api/v1/docs', (req, res) => {
  res.json({
    openapi: '3.0.0',
    info: {
      title: 'Recipe API',
      version: '1.0.0',
      description: 'API for searching and retrieving recipe data'
    },
    paths: {
      '/api/v1/recipes': {
        get: {
          summary: 'Get all recipes (paginated, sorted by rating)',
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } }
          ]
        }
      },
      '/api/v1/recipes/search': {
        get: {
          summary: 'Search recipes with filters',
          parameters: [
            { name: 'title', in: 'query', schema: { type: 'string' } },
            { name: 'cuisine', in: 'query', schema: { type: 'string' } },
            { name: 'rating', in: 'query', schema: { type: 'string' }, description: 'Supports operators: >=4.5, <=3.0, =4.0, >3.5, <4.5' },
            { name: 'total_time', in: 'query', schema: { type: 'string' }, description: 'Supports operators: >=60, <=120, etc.' },
            { name: 'calories', in: 'query', schema: { type: 'string' }, description: 'Supports operators: >=300, <=500, etc.' },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } }
          ]
        }
      }
    }
  });
});

function parseOperator(value) {
  if (!value) return null;

  const str = String(value).trim();

  if (str.startsWith('>=')) {
    return { operator: 'gte', value: parseFloat(str.substring(2)) };
  } else if (str.startsWith('<=')) {
    return { operator: 'lte', value: parseFloat(str.substring(2)) };
  } else if (str.startsWith('>')) {
    return { operator: 'gt', value: parseFloat(str.substring(1)) };
  } else if (str.startsWith('<')) {
    return { operator: 'lt', value: parseFloat(str.substring(1)) };
  } else if (str.startsWith('=')) {
    return { operator: 'eq', value: parseFloat(str.substring(1)) };
  } else {
    const num = parseFloat(str);
    if (!isNaN(num)) {
      return { operator: 'eq', value: num };
    }
  }

  return null;
}

app.get('/api/v1/recipes', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    const { count } = await supabase
      .from('recipes')
      .select('*', { count: 'exact', head: true });

    let query = supabase
      .from('recipes')
      .select('*')
      .order('rating', { ascending: false, nullsFirst: false })
      .order('id', { ascending: true })
      .range(offset, offset + limit - 1);

    const { data, error } = await query;

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    res.json({
      page,
      limit,
      total: count || 0,
      data: data || []
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/v1/recipes/search', async (req, res) => {
  try {
    const {
      title,
      cuisine,
      rating: ratingParam,
      total_time: totalTimeParam,
      calories: caloriesParam,
      page: pageParam,
      limit: limitParam
    } = req.query;

    const page = parseInt(pageParam) || 1;
    const limit = parseInt(limitParam) || 10;
    const offset = (page - 1) * limit;

    let query = supabase.from('recipes').select('*', { count: 'exact' });

    if (title) {
      query = query.ilike('title', `%${title}%`);
    }

    if (cuisine) {
      query = query.ilike('cuisine', `%${cuisine}%`);
    }

    if (ratingParam) {
      const ratingFilter = parseOperator(ratingParam);
      if (ratingFilter) {
        query = query[ratingFilter.operator]('rating', ratingFilter.value);
      }
    }

    if (totalTimeParam) {
      const timeFilter = parseOperator(totalTimeParam);
      if (timeFilter) {
        query = query[timeFilter.operator]('total_time', timeFilter.value);
      }
    }

    if (caloriesParam) {
      const caloriesFilter = parseOperator(caloriesParam);
      if (caloriesFilter) {
        query = query[caloriesFilter.operator]('calories_int', caloriesFilter.value);
      }
    }

    const countQuery = query;
    const { count } = await countQuery;

    query = query
      .order('rating', { ascending: false, nullsFirst: false })
      .order('id', { ascending: true })
      .range(offset, offset + limit - 1);

    const { data, error } = await query;

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    res.json({
      page,
      limit,
      total: count || 0,
      data: data || []
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`Recipe API server running on port ${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
  console.log(`API docs: http://localhost:${PORT}/api/v1/docs`);
});
