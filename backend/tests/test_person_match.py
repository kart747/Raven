import pytest

from app.person_match import same_person


def test_nanded_by_election_is_a_different_person():
    # The 18th Lok Sabha record is the late MP; the 2024 by-election winner (his son) has the seat's affidavit.
    assert not same_person("Chavan Vasantrao Balwantrao", "Chavan Ravindra Vasantrao")
    assert not same_person("Chavan Ravindra Vasantrao", "Chavan Vasantrao Balwantrao")


@pytest.mark.parametrize("a, b", [
    ("Adoor Prakash", "Adv Adoor Prakash"),                                  # title
    ("Alok Kumar Suman", "Dr. Alok Kumar Suman"),
    ("Kumari Selja", "Selja"),                                               # one-word name after the title
    ("Mala Rajya Laxmi Shah", "Mala Rajya Lakshmi Shah"),                    # spelling
    ("Virendra Singh", "Birendra Singh"),
    ("Anand Bhadauria", "Anand Bhadauriya"),
    ("Daggubati Purandeswari", "Daggubati Purandheshwari"),
    ("Chandrakant Raghunath Patil", "C R Patil"),                            # initials
    ("D K Aruna", "Aruna. D. K"),                                            # initials and word order
    ("Bharatsinhji Shankarji Dabhi", "Dabhi Bharatsinhji Shankarji"),        # word order
    ("Bag Mitali", "Mitali Bag"),
    ("Piyush Vedprakash Goyal", "Piyush Goyal"),                             # middle name left out
    ("Vasantrao Balwantrao Chavan", "Chavan Vasantrao Balwantrao"),          # Nanded: the late MP's own affidavit
    ("D Ravi Kumar", "Ravikumar. D"),                                        # one word split two ways
    ("Rani Srikumar", "Dr Rani Sri Kumar"),                                  # "Sri" is also part of the name
    ("Balya Mama Suresh Gopinath Mhatre", "Suresh Gopinath Mhatre Alias Balya Mama"),
    ("Rajesh Ranjan", "Rajesh Ranjan Alias Pappu Yadav"),                    # nickname after "alias"
    ("T Sumathy Alias Thamizhachi Thangapandian", "Sumathy T"),
    ("Janardan Mishra", "Janardan Mishra S/O Ramdhar Prasad Mishra"),        # "S/O" suffix
    ("Hasmukhbhai Somabhai Patel", "Hasmukhbhai Patel (H.S.Patel)"),
    ("Vishal (Dada) Prakashbapu Patil", "Vishaldada Prakashbapu Patil"),     # bracketed part of the name
    ("Md. Rakibul Hussain", "Rakibul Hussain"),
    ("Chh. Udayanraje Pratapsinha Maharaj Bhonsle", "Shrimant Chh Udayanraje Pratapsinhamaharaj Bhonsle"),
])
def test_same_person_despite_spelling_titles_and_order(a, b):
    assert same_person(a, b)
    assert same_person(b, a)


@pytest.mark.parametrize("a, b", [
    ("Rahul Gandhi", "Priyanka Gandhi Vadra"),                               # same surname only
    ("Sanjay Singh", "Sanjay Kumar Singh Rathore"),                          # too many extra words
    ("Amit Shah", "Amit Singh"),
    ("Rajesh Kumar", "Rakesh Kumar"),                                        # one letter differs in the given name
    ("Selja", "Kumari Shailja"),
    ("Mahesh", "Mahesh Sharma"),                                             # one word is not enough
    ("Ram Kumar", "Ramesh Kumar"),                                           # a prefix is not a match
    ("Yaduveer Wadiyar", "Yaduveer Krishnadatta Chamaraja Wadiyar"),         # two extra words: too loose to trust
])
def test_different_people_are_not_matched(a, b):
    assert not same_person(a, b)
    assert not same_person(b, a)


def test_missing_names_never_match():
    assert not same_person(None, "Anyone Here")
    assert not same_person("", "")
