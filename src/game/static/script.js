const userProfileHeader = document.getElementById("user-profile");

if (userProfileHeader) userProfileHeader.innerText = user.email;

function showTask() {
    document.getElementById("trial").style.display = "none";

    document.getElementById("quiz-container").style.display = "block";
}

function checkAnswer(choice) {
    if (choice == 2) {
        alert("Korrekt!")
    }
    
    else {
        alert("Bist du dumm?")
    }
}

function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('sidebar-overlay').classList.toggle('active');
}