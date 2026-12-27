import React from 'react';
import { useFilmes } from '../hooks/useFilmes';
import { Link } from 'react-router-dom';
import { MovieCard } from '../components/MovieCard';

export default function Home() {
  const { filmes, loading, error } = useFilmes();

 return (
    <div className="container">
      <h1 className="main-title">Filmes em Cartaz</h1>
      <div className="grid-filmes">
        {loading ? (
          <p>Carregando filmes...</p>
        ) : error ? (
          <p role="alert">Não foi possível carregar os filmes. Verifique a conexão com o servidor e tente novamente mais tarde.</p>
        ) : filmes.length === 0 ? (
          <p>Nenhum filme em cartaz no momento.</p>
        ) : (
          filmes.map((filme) => (
            /* O tabIndex permite que o container receba foco para a borda vermelha */
            <div key={filme.id} className="card-filme" tabIndex="0">
              <div className="image-wrapper">
                <img src={filme.capa_url} alt={filme.titulo} />
              </div>
              <div className="card-info">
                <h3>{filme.titulo}</h3>
<p className="film-premiere">
  Estreia: {filme.estreia ? new Date(filme.estreia.substring(0, 10) + 'T00:00:00').toLocaleDateString('pt-BR') : 'Data indisponível'}
</p>
                {filme.sessao_id ? (
                  <Link to={`/sessao/${filme.id}`} className="btn-comprar">
                    Ingressos
                  </Link>
                ) : (
                  <button className="btn-comprar" type="button" disabled>
                    Sem sessões cadastradas
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
