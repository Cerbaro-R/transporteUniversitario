-- Atualiza o Terminal de validação a partir de qualquer posição anterior do seed.
UPDATE pontos_embarque AS ponto
SET longitude = -52.548020,
    updated_at = NOW()
FROM rotas AS rota
JOIN usuarios AS organizador ON organizador.id = rota.organizador_id
WHERE ponto.rota_id = rota.id
  AND organizador.email = 'organizador@transporte.com'
  AND rota.nome = 'Demonstração'
  AND ponto.nome = 'Terminal de validação'
  AND ponto.latitude = -26.961400
  AND ponto.longitude IN (-52.541000, -52.546000);
