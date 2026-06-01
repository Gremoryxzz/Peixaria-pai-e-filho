# 🐟 Peixaria Pai e Filho

Uma aplicação web moderna, responsiva e de página única (SPA) desenvolvida para a gestão e vendas da **Peixaria Pai e Filho**. O projeto unifica a interface de atendimento ao cliente (cardápio, carrinho de compras e acompanhamento de pedidos) e um painel administrativo completo (gestão de estoque, catálogo, fluxo de caixa e status de pedidos) em uma única aplicação otimizada para navegadores.

---

## 🚀 Funcionalidades Principais

### 🛒 Área do Cliente
* **Cardápio Digital:** Visualização dos pescados e frutos do mar com fotos ou emojis representativos, preços e unidade de medida, além de badges indicativos de baixo estoque ou produto esgotado.
* **Filtros por Categoria:** Navegação rápida entre categorias como Peixes, Frutos do Mar e Outros.
* **Carrinho de Compras Otimizado:** Controle simples de quantidade (adicionar/remover/excluir itens) com cálculo automático do subtotal e total.
* **Checkout Inteligente:**
  * Opção de **Entrega** (com taxa de frete automática e campo de endereço) ou **Retirada na Loja** (grátis).
  * Métodos de pagamento suportados: Dinheiro, PIX (com geração dinâmica de **QR Code** e chave "copia e cola"), Cartão de Crédito e Cartão de Débito.
  * Validador visual para formulário de cartões de crédito e débito.
* **Acompanhamento em Tempo Real:** Sistema de rastreamento do progresso do pedido com passos visuais (Recebido -> Preparando -> Pronto -> Entregue) e estimativa de tempo restante.
* **Localização Integrada:** Dados completos da loja (endereço, funcionamento, contatos), mapa interativo do Google Maps integrado e atalho para rotas de GPS.

### 🔐 Painel Administrativo (Área do Admin)
* **Autenticação Segura:** Login protegido integrado ao serviço Supabase Auth.
* **Dashboard de Métricas:**
  * Indicadores rápidos: total de pedidos do dia, faturamento acumulado, pedidos pendentes e produtos com estoque crítico.
  * Listagem expressa dos últimos pedidos ativos e estoque em alerta.
  * Interruptor geral de Delivery (permite desativar temporariamente as entregas para os clientes).
* **Gestão de Pedidos Ativos:** Listagem e filtragem de pedidos por status (Todos, Pendentes, Preparando, Prontos), com atualização rápida do status do pedido.
* **Histórico Completo:**
  * Busca em tempo real por nome do cliente, código do pedido ou produtos.
  * Filtros avançados por status (inclusive Cancelados e Entregues).
  * Exportação de dados consolidados do histórico em formato **CSV**.
* **Gestão Financeira e Caixa:**
  * Controle de pagamentos pendentes e recebidos.
  * Calculadora de troco integrada para pagamentos em dinheiro.
  * Resumo financeiro consolidado por método de pagamento.
* **Gerenciador do Catálogo de Produtos:**
  * Formulário completo para adicionar ou editar produtos (Nome, Categoria, Preço, Unidade, Estoque Inicial, Estoque Mínimo de segurança, Descrição, Imagem e Visibilidade no Cardápio).
  * Ordenação personalizada por nome, preço e nível de estoque.
* **Controle Exclusivo de Estoque:** Grid dedicado para ajuste rápido de quantidade em estoque dos itens.

---

## 🛠️ Tecnologias Utilizadas

O projeto foi construído utilizando tecnologias web puras (Vanilla) focando em excelente desempenho, zero dependências complexas de build e portabilidade:

1. **HTML5:** Estruturação semântica de toda a aplicação (SPA baseada em seções ativas/inativas).
2. **CSS3 (Customizado):** Design moderno com variáveis de cores (CSS custom properties), estilo baseado em Glassmorphism, responsividade móvel completa, tipografia otimizada e animações suaves (toasts, modais, transições de abas).
3. **JavaScript (ES6+):** Lógica da aplicação cliente e administrativa de forma reativa localmente.
4. **IndexedDB:** Banco de dados local no navegador do cliente, utilizado para persistência persistente de:
   * Catálogo de produtos (incluindo imagens carregadas em Base64).
   * Histórico e fluxo de pedidos.
   * Configurações de sistema (status do delivery).
5. **Supabase Auth:** Autenticação no painel administrativo via API REST do Supabase.
6. **Tabler Icons:** Biblioteca de ícones vetoriais modernos e minimalistas.
7. **QRCode.js:** Geração instantânea de QR Code no lado do cliente para pagamentos via PIX.

---

## 📂 Estrutura do Repositório

```text
├── index.html          # Estrutura HTML da SPA (Telas do Cliente, Admin, Modais e Toasts)
├── style.css           # Estilização completa da aplicação (Layout, Tema, Responsividade)
├── app.js              # Toda a inteligência da aplicação (Conexão IndexedDB, Supabase, Fluxo de Caixa e UI)
├── favicon-192.png     # Ícone do aplicativo para dispositivos móveis
└── README.md           # Documentação oficial do projeto
```

---

## ⚙️ Configuração e Inicialização

Como o projeto é desenvolvido em tecnologias estáticas nativas, você não precisa compilar nem instalar pacotes npm complexos.

### 1. Requisitos
* Um navegador web moderno (Chrome, Edge, Firefox, Safari) compatível com IndexedDB.
* Uma conta ou projeto no [Supabase](https://supabase.com/) (caso queira gerenciar as credenciais administrativas personalizadas).

### 2. Executando Localmente
Basta abrir o arquivo `index.html` diretamente no navegador ou utilizar uma extensão de servidor local (ex: *Live Server* no VS Code ou `python -m http.server` no terminal).

### 3. Integração com Supabase
No topo do arquivo [app.js](file:///d:/PeixariaPaieFilho/app.js#L207-L208), você encontrará as constantes de conexão com o banco de dados/autenticação:

```javascript
const SUPABASE_URL  = 'SUA_SUPABASE_URL';
const SUPABASE_KEY  = 'SUA_SUPABASE_ANON_KEY';
```

Caso queira utilizar o seu próprio servidor Supabase:
1. Crie um projeto no Supabase.
2. Ative o serviço de **Authentication** por Email/Senha no painel do Supabase.
3. Cadastre um usuário administrador com e-mail e senha.
4. Substitua as chaves acima no `app.js` pelas credenciais do seu projeto.

### 4. Armazenamento e Inicialização de Dados
Na primeira execução, o script `app.js` migrará automaticamente dados antigos armazenados no `localStorage` para o **IndexedDB** ou carregará o catálogo inicial padrão contendo pescados como Tilápia, Pescada, Camarão, badejo, lula, lagosta, polvo e mariscos.

As imagens dos produtos adicionados pelo administrador são convertidas automaticamente para o formato **Base64** e salvas localmente no IndexedDB, mantendo a experiência do aplicativo funcional mesmo sem internet.

---

## 💻 Licença

Este projeto é desenvolvido para uso interno e comercial da **Peixaria Pai e Filho**. Todos os direitos reservados.
