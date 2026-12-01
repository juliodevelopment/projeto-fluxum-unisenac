const formLogin = document.getElementById('formLogin');
const usuario = document.getElementById('usuario');
const senha = document.getElementById('senha');
const entrar = document.getElementById('entrar');
const mensagemLogin = document.getElementById('mensagemLogin');
const botao = document.getElementById('btnMostrar');

botao.addEventListener('click', () => {
    // Verifica o tipo atual e alterna entre 'text' e 'password'
    if (senha.type === 'password') {
      senha.type = 'text'
      botao.innerHTML = '<i class="bi bi-eye-slash"></i>';
    } else {
      senha.type = 'password';
      botao.innerHTML = '<i class="bi bi-eye-fill"></i>';
    }
});

formLogin.addEventListener('submit', async evento => {
    evento.preventDefault();

    if(entrar.disabled){
        return;
    }

    entrar.disabled = true;
    mensagemLogin.textContent = 'Verificando acesso...';

    try {
        const resposta = await window.auth.login({
            usuario: usuario.value.trim(),
            senha: senha.value
        });

        senha.value = '';
        if(resposta.ok){
            window.auth.abrirPrincipal();
            return;
        }

        mensagemLogin.textContent = resposta.erro;
    } catch (error) {
        mensagemLogin.textContent = `Não foi possível entrar. Tente novamente\n${error}`;
        senha.value = '';
        entrar.disabled = false;
        
    }
    entrar.disabled = false;
    senha.focus();
});