import { useState, useEffect } from 'react';
import api from '../services/api';

export function useFilmes() {
  const [filmes, setFilmes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    api.get('/filmes')
      .then(response => setFilmes(response.data))
      .catch(err => {
        console.error('Erro ao buscar filmes:', err);
        setError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  return { filmes, loading, error };
}
