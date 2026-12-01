const { app, BrowserWindow, dialog, ipcMain, Menu } = require('electron')
const path = require('node:path');
const db = require('./js/database.js');
const { pathToFileURL } = require('node:url');
const { useActionState } = require('react');

const cadastros = ['alunos', 'cursos', 'matriculas'];
const paginasInternas = ['principal', ...cadastros];

const mensagemDuplicidade = {
    alunos: 'Este e-mail já está cadastrado.',
    cursos: 'Já existe um curso com esse nome.',
    matriculas: 'Este aluno já está matriculado neste curso.'
};

const mensagensMySQL = {
    ER_ROW_IS_REFERENCED_2: 'Há matriculas vinculadas. Exclua essas matriculas primeiro.',
    ER_NO_REFERENCED_ROW_2: 'Alunos ou curso não encontrado. Atualize a lista.',
    ER_ACCESS_DENIED_ERROR: 'Acesso ao MySQL negado. Confira o usuário e a senha do arquivo .env.',
    ER_BAD_DB_ERROR: 'Banco não encontrado. Execute banco.sql e confira o arquivo .env.',
    ER_NO_SUCH_TABLE: 'Tabela não encontrada. Confira o banco configurado no arquivo .env.', 
    ER_BAD_FIELD_ERROR: 'Coluna não encontrada. Confira na estrutura das tabelas.',
    ER_TABLEACCESS_DENIED_ERROR: 'A conta do MySQL não tem permissão para acessar essa tabela.'
}

let janela = null;
let sessao = null;

function caminho(pagina) {
    return path.join(__dirname, 'html/' + pagina + '.html');
}

function origemValida(evento, pagina){
    return Boolean(
        janela &&
        evento.sender === janela.webContents &&
        evento.senderFrame &&
        evento.senderFrame === janela.webContents.mainFrame &&
        evento.senderFrame.url === pathToFileURL(caminho(pagina)).href
    );
}

function abrirTela(pagina) {
    janela.loadFile(caminho(pagina)).catch(erro => {
        console.error('Falha ao abrir tela:', pagina, erro.code)
    });
}


function respostaErro(erro, pagina){
    if(erro.code === 'VALIDACAO'){
        return {ok: false, erro: erro.message};
    }
    if(erro.code === 'ER_DUP_ENTRY'){
        return {ok: false, erro: mensagemDuplicidade[pagina] || 'Já existe um registro com esses dados.'};
    }
    console.error('Falha na operação', pagina, erro.code || erro.name);

    return {ok: false, erro: mensagensMySQL[erro.code] || 'Não foi possível concluir a operação. Confira se o MySQL está em execução.'};
}

ipcMain.handle('auth:login', async(evento, dados) => {
    if(!origemValida(evento, 'login')){
        return {ok: false, erro: 'Abra a tabela de login.'};
    }

    sessao = null;

    try {
        const usuario = await db.autenticar(dados);

        if(!origemValida(evento, 'login')){
            return {ok: false, erro: 'Tela de login foi fechada.'};
        }
        sessao = usuario;
        return {ok: true};
    } catch (error) {
        return respostaErro(error, 'login');
    }
});

ipcMain.on('auth:abrirPrincipal', evento => {
    if(sessao && origemValida(evento, 'login')){
        abrirTela('principal');
    }
});

ipcMain.on('auth:sair', evento => {
    if(sessao && paginasInternas.some(pagina => origemValida(evento, pagina))){
        sessao = null;
        abrirTela('login');
    }
});

ipcMain.on('menu:abrir', (evento, destino) => {
    if(sessao && origemValida(evento, 'principal') && cadastros.includes(destino)){
        abrirTela(destino);
    }
});

ipcMain.on('menu:inicio', evento => {
    if(sessao && cadastros.some(pagina => origemValida(evento, pagina))){
        abrirTela('principal');
    }
});


function registrar(pagina, operacao, acao){
    ipcMain.handle(pagina + ':' + operacao, async (evento, dados) => {
        if(!sessao || !origemValida(evento, pagina)){
            return {ok: false, erro: 'Acesso ao cadastro não autorizado.'};
        }

        try {
            return {ok: true, dados: await acao(dados, evento)};
        } catch (error) {
            return respostaErro(error, pagina);
        }
    });
}

function registrarCadastro(pagina, nome, cadastro){
    registrar(pagina, 'listar', cadastro.listar);
    registrar(pagina, 'criar', cadastro.criar);
    registrar(pagina, 'atualizar', cadastro.atualizar);

    registrar(pagina, 'excluir', async (IdleDeadline, evento) => {
        if(!Number.isInteger(id) || id <= 0 || id > 4294967295){
            return { cancelado: true };
        }

        const sessaoAtual = sessao;
        const escolha = await dialog.showMessageBox(janela, {
            type: 'question',
            title: 'Excluir ' + nome,
            message: `Excluir ${nome} de código ${id}?`,
            buttons: ['Cancelar', 'Excluir'],
            defaultId: 0,
            cancelId: 0
        });

        if(escolha.response !== 1 || sessao !== sessaoAtual || !origemValida(evento, pagina)){
            return { cancelado: true };
        }
        return cadastro.excluir(id);
    })
}
registrarCadastro('alunos', 'aluno', db.alunos);
registrarCadastro('cursos', 'curso', db.cursos);

function criarJanela() {
    janela = new BrowserWindow({
        width: 500,
        height: 650,
        minWidth: 550,
        minHeight: 650,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true
        }
    });
    janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    janela.webContents.on('will-navigate', evento => evento.preventDefault());
    janela.on('closed', () => {
        janela = null;
        sessao = null;
    });
    abrirTela('login');
}

app.whenReady().then( () => {
    Menu.setApplicationMenu(null);
    criarJanela()
    app.on('activate', () => {
        if(!janela){
            criarJanela();
        }
    });
});

app.on('window-all-closed', () => {
    if(process.platform !== 'darwin'){
        app.quit();
    }
})

let encerrando = false;
app.on('before-quit', evento => {
    if(encerrando){
        return;
    }
    evento.preventDefault();
    encerrando = true;

    db.fechar().catch(erro => console.error('Falha ao fechar o MySQL: ', erro.code || erro.name))
    .finally(() => app.quit());
});