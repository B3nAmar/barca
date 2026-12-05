var Planning = function(nm, tp, dt){
	this.name = nm;
	this.type = tp || "";
    this.detail = dt || "";
	this.grille = [];
    for (var i = 0; i < 7; i++) {
        this.grille.push(Array(48).fill(null));
    }
};

Planning.prototype.verifierIndices = function(jour, creneau) {
    if((jour < 0 || jour > 6 )||(creneau < 0 || creneau > 47 )){
        throw new Error("Erreur: jour ou créneaux incorrect");
    }
};

Planning.prototype.definirCreneau = function(jour, creneau, valeur) {
    this.verifierIndices(jour, creneau);
    this.grille[jour][creneau] = valeur;
};

Planning.prototype.getCreneau = function(jour, creneau) {
    this.verifierIndices(jour, creneau);
    return this.grille[jour][creneau];
};

Planning.heureToCreneau = function(heureStr) {
    var HM = heureStr.split(':');
    var cr = 2* HM[0] ;
    if(HM[1]>29){
        cr += 1;
    }
    return cr;
};

Planning.creneauToHeure = function(index) {
     var minutes = "00";
     var heures = index/2;
    if(index %2 != 0){
        minutes = "30";
        heures = index/2 -0.5;
    }
    if (heures < 10) {
        heures = "0" + heures;
    }
    return heures + ':'+ minutes;

};

module.exports = Planning;