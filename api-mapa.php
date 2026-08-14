<?php
/**
 * Endpoint de API JSON para o Mapa de Voluntários (Leaflet)
 * 
 * Instruções para o Administrador do Servidor:
 * 1. Edite as credenciais do banco de dados na seção 1 abaixo.
 * 2. Confirme se o nome da tabela/view está correto na seção 2.
 * 3. Confirme se o nome das colunas corresponde exatamente às colunas do MySQL.
 * 4. Salve este arquivo na raiz da pasta do fichário (https://voluntarios.focolares.org.br/fichario/api-mapa.php).
 */

header('Access-Control-Allow-Origin: *'); // Essencial para o Mapa (WordPress) conseguir ler os dados (CORS)
header('Access-Control-Allow-Methods: GET');
header('Content-Type: application/json; charset=utf-8');

// ==================================================
// 1. CREDENCIAIS DO BANCO DE DADOS (Preencher)
// ==================================================
$db_host = 'localhost';
$db_name = 'nome_banco_fichario';
$db_user = 'usuario_banco';
$db_pass = 'senha_banco';

// ==================================================
// 2. TABELA E COLUNAS PÚBLICAS (Validar Nomes)
// ==================================================
// Altere os valores em aspas simples ('') à direita para corresponderem às colunas do banco.
$tabela = 'vw_fichario_geral'; // Pode ser o nome da tabela (ex: voluntarios_tb) ou View

$col_nome     = 'nome';
$col_idade    = 'idade';
$col_situacao = 'situacao';
$col_cidade   = 'cidade';
$col_uf       = 'uf';

// ==================================================
// 3. LÓGICA DE EXTRAÇÃO (Não precisa alterar)
// ==================================================
try {
    // Tenta conectar no banco
    $pdo = new PDO("mysql:host=$db_host;dbname=$db_name;charset=utf8", $db_user, $db_pass);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    // Constrói a query para pegar apenas os campos autorizados e que tenham Cidade/UF preenchidos
    $query = "SELECT 
                $col_nome AS nome, 
                $col_idade AS idade, 
                $col_situacao AS situacao, 
                $col_cidade AS cidade, 
                $col_uf AS uf";

    $query .= " FROM $tabela WHERE $col_cidade IS NOT NULL AND $col_cidade != '' AND $col_uf IS NOT NULL AND $col_uf != ''";

    $stmt = $pdo->prepare($query);
    $stmt->execute();
    $resultados = $stmt->fetchAll(PDO::FETCH_ASSOC);

    // Retorna a lista final
    echo json_encode($resultados, JSON_UNESCAPED_UNICODE);

} catch (PDOException $e) {
    // Retorna status 500 para o Leaflet saber que deu erro e usar Mock.
    http_response_code(500);
    echo json_encode(['erro' => 'Erro de conexao ou sintaxe. Verifique as configs do api-mapa.php']);
    // file_put_contents('erro-banco.log', $e->getMessage()); // Descomente para debugar
}
?>
