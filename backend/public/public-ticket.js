(function () {
    'use strict';

    var form    = document.getElementById('ticketForm');
    var btn     = document.getElementById('submitBtn');
    var spinner = document.getElementById('spinner');
    var btnText = document.getElementById('btnText');
    var box     = document.getElementById('alertBox');
    var aIcon   = document.getElementById('alertIcon');
    var aTitle  = document.getElementById('alertTitle');
    var aDesc   = document.getElementById('alertDesc');
    var aRef    = document.getElementById('alertRef');

    function showAlert(type, icon, title, desc, ref) {
        box.className = 'alert ' + type;
        aIcon.textContent  = icon;
        aTitle.textContent = title;
        aDesc.textContent  = desc;
        aRef.textContent   = ref || '';
        box.style.display  = 'block';
    }

    function setLoading(on) {
        btn.disabled          = on;
        spinner.style.display = on ? 'block' : 'none';
        btnText.textContent   = on ? 'Envoi en cours…' : '✉ Envoyer la demande';
    }

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        box.style.display = 'none';

        var nom         = document.getElementById('nom').value.trim();
        var email       = document.getElementById('email').value.trim();
        var type        = document.getElementById('type').value;
        var priorite    = document.getElementById('priorite').value;
        var titre       = document.getElementById('titre').value.trim();
        var description = document.getElementById('description').value.trim();

        if (!nom || !email || !type || !priorite || !titre || !description) {
            showAlert('error', '⚠️', 'Champs incomplets', 'Veuillez remplir tous les champs obligatoires.');
            return;
        }

        var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        if (!emailOk) {
            showAlert('error', '⚠️', 'Email invalide', 'Veuillez saisir une adresse email valide.');
            return;
        }

        setLoading(true);

        var xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/public/tickets', true);
        xhr.setRequestHeader('Content-Type', 'application/json');

        xhr.onload = function () {
            setLoading(false);
            try {
                var data = JSON.parse(xhr.responseText);
                if (xhr.status >= 200 && xhr.status < 300 && data.success) {
                    showAlert('success', '✅', 'Demande enregistrée !',
                        'Votre ticket a bien été créé. Notre équipe IT a été notifiée et prendra en charge votre demande très prochainement.',
                        '📋 Référence : Ticket N°' + data.data.id + ' (' + data.data.numero + ')');
                    form.reset();
                } else {
                    showAlert('error', '❌', 'Erreur', data.message || 'Une erreur est survenue.');
                }
            } catch (ex) {
                showAlert('error', '❌', 'Erreur inattendue', 'Réponse invalide du serveur.');
            }
        };

        xhr.onerror = function () {
            setLoading(false);
            showAlert('error', '❌', 'Connexion impossible',
                'Impossible de joindre le serveur. Vérifiez votre connexion au réseau interne.');
        };

        xhr.ontimeout = function () {
            setLoading(false);
            showAlert('error', '⏱️', 'Délai dépassé', 'Le serveur met trop de temps à répondre. Réessayez.');
        };

        xhr.timeout = 15000;
        xhr.send(JSON.stringify({ nom: nom, email: email, type: type, priorite: priorite, titre: titre, description: description }));
    });
}());
